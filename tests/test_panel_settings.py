import sys
import types
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import BackgroundTasks
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from tests.hwid_support import Base, load_file
import app
from app import xray
from app.db import crud
from app.db.models import HwidUserDevice, Proxy, User
from app.models.admin import Admin
from app.models.panel_settings import PanelSettingsUpdate
from app.models.proxy import ProxyTypes
from app.models.user import UserStatus
from app.utils.hwid import HwidHeaders

app.__version__ = "test"
panel_settings_router = load_file("tests.ps_router", "app/routers/panel_settings.py")
subscription_router = load_file("tests.ps_subscription", "app/routers/subscription.py")
hwid_router = load_file("tests.ps_hwid", "app/routers/hwid.py")
xray_config = load_file("tests.ps_xray_config", "app/xray/config.py")
ps_migration = load_file(
    "tests.ps_migration",
    "app/db/migrations/versions/a2b3c4d5e6f7_add_panel_settings.py",
)


def minimal_vless_config():
    return {
        "inbounds": [
            {
                "tag": "vless-in",
                "protocol": "vless",
                "port": 443,
                "settings": {"decryption": "none", "clients": []},
                "streamSettings": {"network": "tcp", "security": "none"},
            }
        ],
        "outbounds": [{"protocol": "freedom", "tag": "direct"}],
    }


class PanelSettingsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def test_store_round_trip_and_header_validation(self):
        initial = crud.get_panel_settings(self.db)
        self.assertTrue(initial.sub_hide_settings)
        self.assertFalse(initial.hwid_require_device_for_xray)

        updated = crud.update_panel_settings(
            self.db,
            PanelSettingsUpdate(
                hwid_fallback_device_limit=3,
                hwid_require_device_for_xray=True,
                sub_profile_title="MyVPN",
                sub_hide_settings=False,
                users_autodelete_days=14,
            ),
        )
        self.assertEqual(updated.hwid_fallback_device_limit, 3)
        self.assertTrue(updated.hwid_require_device_for_xray)
        self.assertEqual(updated.sub_profile_title, "MyVPN")
        self.assertFalse(updated.sub_hide_settings)
        self.assertEqual(updated.users_autodelete_days, 14)

        reloaded = crud.get_panel_settings(self.db)
        self.assertEqual(reloaded.model_dump(), updated.model_dump())

        with self.assertRaises(ValidationError):
            PanelSettingsUpdate(sub_profile_title="bad\r\nheader")

    def test_api_handlers_and_xray_resync_on_gate_change(self):
        sudo_admin = Admin(username="root", is_sudo=True)
        synced = []
        xray.operations = SimpleNamespace(sync_all_cores=lambda: synced.append(True))

        body = panel_settings_router.get_panel_settings(db=self.db, admin=sudo_admin)
        self.assertFalse(body.hwid_require_device_for_xray)

        # Saving without changing gate does not schedule sync_all_cores
        bg1 = BackgroundTasks()
        updated = body.model_copy(update={"sub_profile_title": "UpdatedTitle"})
        saved1 = panel_settings_router.put_panel_settings(
            settings=PanelSettingsUpdate(**updated.model_dump()),
            bg=bg1,
            db=self.db,
            admin=sudo_admin,
        )
        self.assertEqual(saved1.sub_profile_title, "UpdatedTitle")
        self.assertEqual(len(bg1.tasks), 0)

        # Toggling hwid_require_device_for_xray schedules sync_all_cores
        bg2 = BackgroundTasks()
        toggled = saved1.model_copy(update={"hwid_require_device_for_xray": True})
        saved2 = panel_settings_router.put_panel_settings(
            settings=PanelSettingsUpdate(**toggled.model_dump()),
            bg=bg2,
            db=self.db,
            admin=sudo_admin,
        )
        self.assertTrue(saved2.hwid_require_device_for_xray)
        self.assertEqual(len(bg2.tasks), 1)
        bg2.tasks[0].func(*bg2.tasks[0].args, **bg2.tasks[0].kwargs)
        self.assertEqual(len(synced), 1)

    def test_hide_settings_header_and_runtime_hwid_limit(self):
        user = User(username="alice", status=UserStatus.active)
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)

        fake_req = SimpleNamespace(url="https://example.com/sub/tok", headers={})
        fake_user = SimpleNamespace(
            username="alice",
            used_traffic=0,
            data_limit=None,
            expire=None,
        )

        # Default: sub_hide_settings=True -> hide-settings: 1
        panel = subscription_router._resolve_panel_settings(self.db)
        headers = subscription_router._base_subscription_headers(fake_req, fake_user, panel=panel)
        self.assertEqual(headers.get("hide-settings"), "1")

        # Turn off sub_hide_settings and lower global HWID limit to 1 via DB
        crud.update_panel_settings(
            self.db,
            PanelSettingsUpdate(
                sub_hide_settings=False,
                hwid_fallback_device_limit=1,
            ),
        )
        panel = subscription_router._resolve_panel_settings(self.db)
        headers = subscription_router._base_subscription_headers(fake_req, fake_user, panel=panel)
        self.assertNotIn("hide-settings", headers)

        r1 = crud.check_and_register_hwid(self.db, user, HwidHeaders(hwid="device-1111111111"))
        self.assertTrue(r1.subscription_allowed)
        self.assertTrue(r1.newly_registered)
        r2 = crud.check_and_register_hwid(self.db, user, HwidHeaders(hwid="device-2222222222"))
        self.assertFalse(r2.subscription_allowed)
        self.assertTrue(r2.max_device_reached)

    def test_hwid_xray_gate_in_config_operations_subscription_and_hwid_api(self):
        # Enable gate in panel settings
        crud.update_panel_settings(
            self.db,
            PanelSettingsUpdate(hwid_enabled=True, hwid_require_device_for_xray=True),
        )

        u_unbound = User(username="unbound", status=UserStatus.active, hwid_device_limit=None)
        u_bound = User(username="bound", status=UserStatus.active, hwid_device_limit=None)
        u_bypass = User(username="tgproxy", status=UserStatus.active, hwid_device_limit=0)
        for u, uid in (
            (u_unbound, "11111111-1111-1111-1111-111111111111"),
            (u_bound, "22222222-2222-2222-2222-222222222222"),
            (u_bypass, "33333333-3333-3333-3333-333333333333"),
        ):
            self.db.add(Proxy(user=u, type=ProxyTypes.VLESS, settings={"id": uid, "flow": ""}))
        self.db.commit()
        self.db.refresh(u_unbound)
        self.db.refresh(u_bound)
        self.db.refresh(u_bypass)

        self.db.add(HwidUserDevice(user_id=u_bound.id, hwid="bound-device-12345"))
        self.db.commit()

        @contextmanager
        def use_test_db():
            yield self.db

        loaded = xray_config.XRayConfig(minimal_vless_config(), api_port=18120)
        with patch.object(xray_config, "GetDB", use_test_db):
            generated = loaded.include_db_users()

        vless_in = next(i for i in generated["inbounds"] if i.get("tag") == "vless-in")
        emails = {c["email"] for c in vless_in["settings"]["clients"]}
        self.assertNotIn(f"{u_unbound.id}.unbound", emails)
        self.assertIn(f"{u_bound.id}.bound", emails)
        self.assertIn(f"{u_bypass.id}.tgproxy", emails)

        # Test operations.add_user skips unbound, allows bypass
        import app.utils.concurrency as concurrency
        import xray_api.exceptions as xray_exc

        node_mod = types.ModuleType("app.xray.node")
        node_mod.XRayNode = object
        sys.modules["app.xray.node"] = node_mod
        xray.exc = xray_exc
        with patch.object(concurrency, "threaded_function", lambda fn: fn):
            operations = load_file("tests.ps_operations", "app/xray/operations.py")

        added = []
        removed = []
        xray.config = loaded
        xray.hosts = {}
        xray.nodes = {}
        xray.api = SimpleNamespace(
            add_inbound_user=lambda tag, user, timeout=None: added.append((tag, user.email)) or True,
            remove_inbound_user=lambda tag, email, timeout=None: removed.append((tag, email)) or True,
        )

        from app.models.proxy import VLESSSettings

        fake_validated = SimpleNamespace(
            inbounds={ProxyTypes.VLESS: ["vless-in"]},
            proxies={
                ProxyTypes.VLESS: VLESSSettings(
                    id="33333333-3333-3333-3333-333333333333",
                    flow="",
                )
            },
        )
        with patch.object(operations, "GetDB", use_test_db), \
                patch.object(operations.UserResponse, "model_validate", return_value=fake_validated):
            operations.add_user(u_unbound)
            self.assertEqual(added, [])
            operations.add_user(u_bypass)
            self.assertEqual(added, [("vless-in", f"{u_bypass.id}.tgproxy")])

            # Changing tgproxy from bypass (0) back to None (0 devices) removes it on update_user
            u_bypass.hwid_device_limit = None
            self.db.commit()
            operations.update_user(u_bypass)
            self.assertEqual(removed, [("vless-in", f"{u_bypass.id}.tgproxy")])

        # First HWID registration via subscription triggers xray.operations.add_user
        sub_added = []
        xray.operations = SimpleNamespace(add_user=lambda dbuser: sub_added.append(dbuser.username))
        req = SimpleNamespace(
            headers={"x-hwid": "first-device-987654", "user-agent": "Happ/2.0"},
            client=SimpleNamespace(host="1.2.3.4"),
        )
        res = subscription_router.enforce_hwid(req, self.db, u_unbound)
        self.assertTrue(res.newly_registered)
        self.assertEqual(sub_added, ["unbound"])

        # Deleting the last HWID device via admin API schedules xray.operations.remove_user
        hwid_removed = []
        xray.operations = SimpleNamespace(
            add_user=lambda dbuser: None,
            remove_user=lambda dbuser: hwid_removed.append(dbuser.username),
        )
        bg_del = BackgroundTasks()
        del_res = hwid_router.delete_user_hwid_device(
            bg=bg_del,
            hwid="first-device-987654",
            dbuser=u_unbound,
            db=self.db,
            admin=Admin(username="root", is_sudo=True),
        )
        self.assertEqual(del_res["detail"], "Device deleted")
        self.assertEqual(len(bg_del.tasks), 1)
        bg_del.tasks[0].func(*bg_del.tasks[0].args, **bg_del.tasks[0].kwargs)
        self.assertEqual(hwid_removed, ["unbound"])

    def test_inactive_subscription_direct_stubs(self):
        import base64
        import json
        import yaml
        from urllib.parse import unquote
        from app.subscription.share import generate_inactive_stub_subscription

        msg = "⚠️ У вас закончилась подписка"

        # v2ray-json: single freedom/direct outbound with all traffic routed to direct
        v2_json = json.loads(generate_inactive_stub_subscription(msg, "v2ray-json", as_base64=False))
        self.assertEqual(len(v2_json), 1)
        self.assertEqual(v2_json[0]["remarks"], msg)
        self.assertEqual(v2_json[0]["outbounds"], [{"tag": "direct", "protocol": "freedom", "settings": {}}])
        self.assertEqual(v2_json[0]["routing"]["rules"][0]["outboundTag"], "direct")

        # clash-meta: DIRECT group + MATCH,DIRECT
        clash_data = yaml.safe_load(generate_inactive_stub_subscription(msg, "clash-meta", as_base64=False))
        self.assertEqual(clash_data["proxies"], [])
        self.assertEqual(clash_data["proxy-groups"][0]["name"], msg)
        self.assertEqual(clash_data["proxy-groups"][0]["proxies"], ["DIRECT"])
        self.assertEqual(clash_data["rules"], ["MATCH,DIRECT"])

        # sing-box: direct outbound + route.final
        sb = json.loads(generate_inactive_stub_subscription(msg, "sing-box", as_base64=False))
        self.assertEqual(sb["outbounds"], [{"type": "direct", "tag": msg}])
        self.assertEqual(sb["route"]["final"], msg)

        # v2ray base64 link
        b64 = generate_inactive_stub_subscription(msg, "v2ray", as_base64=True)
        decoded = base64.b64decode(b64).decode("utf-8")
        self.assertTrue(decoded.startswith("vless://"))
        self.assertEqual(unquote(decoded.split("#", 1)[1]), msg)

        # outline error object
        outline = json.loads(generate_inactive_stub_subscription(msg, "outline", as_base64=False))
        self.assertEqual(outline["error"]["message"], msg)

        # Subscription router picks status-specific message and sets base64 announce header
        panel = crud.get_panel_settings(self.db)
        expired_user = SimpleNamespace(status=UserStatus.expired)
        limited_user = SimpleNamespace(status=UserStatus.limited)
        disabled_user = SimpleNamespace(status=UserStatus.disabled)
        active_user = SimpleNamespace(status=UserStatus.active)
        self.assertEqual(subscription_router._inactive_stub_message(expired_user, panel), panel.sub_expired_stub_text)
        self.assertEqual(subscription_router._inactive_stub_message(limited_user, panel), panel.sub_limited_stub_text)
        self.assertEqual(subscription_router._inactive_stub_message(disabled_user, panel), panel.sub_disabled_stub_text)
        self.assertIsNone(subscription_router._inactive_stub_message(active_user, panel))

        resp = subscription_router._inactive_stub_response(
            msg, "v2ray-json", "application/json", False, {"hide-settings": "1"}
        )
        self.assertTrue(resp.headers["announce"].startswith("base64:"))
        self.assertEqual(
            base64.b64decode(resp.headers["announce"].split("base64:", 1)[1]).decode("utf-8"),
            msg,
        )

    def test_migration_upgrade_and_downgrade(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        with engine.begin() as conn:
            ctx = MigrationContext.configure(conn)
            with Operations.context(ctx):
                ps_migration.upgrade()
            self.assertTrue(inspect(conn).has_table("panel_settings"))
            with Operations.context(ctx):
                ps_migration.downgrade()
            self.assertFalse(inspect(conn).has_table("panel_settings"))


if __name__ == "__main__":
    unittest.main()
