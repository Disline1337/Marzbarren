import json
import os
import subprocess
import tempfile
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import quote

from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from tests.hwid_support import Base, load_file
import app
from app import xray
from app.models.proxy import HysteriaSettings, ProxySettings, ProxyTypes
from app.models.user import UserStatus

app.__version__ = "test"
xray_config = load_file("tests.hysteria_config", "app/xray/config.py")


def minimal_config(inbounds):
    return {
        "inbounds": inbounds,
        "outbounds": [{"protocol": "freedom", "tag": "direct"}],
    }


def cache_host(**kwargs):
    values = {
        "remark": "node",
        "address": ["203.0.113.10"],
        "port": None,
        "path": None,
        "sni": [],
        "host": [],
        "alpn": "",
        "fingerprint": "",
        "tls": None,
        "allowinsecure": False,
        "mux_enable": False,
        "fragment_setting": None,
        "noise_setting": None,
        "random_user_agent": False,
        "use_sni_as_host": False,
        "vless_encryption": None,
        "xhttp_mode": None,
        "xhttp_extra": None,
        "finalmask": None,
    }
    values.update(kwargs)
    return values


def hysteria_inbound():
    return {
        "tag": "hy2",
        "protocol": "hysteria",
        "port": 11451,
        "settings": {"version": 2},
        "streamSettings": {
            "method": "hysteria",
            "security": "tls",
            "tlsSettings": {"serverName": "hy.example"},
            "hysteriaSettings": {
                "version": 2,
                "auth": "transport-auth",
                "masquerade": "https://example.com/dir",
            },
        },
    }


class SettingsTests(unittest.TestCase):
    def test_default_auth_and_empty_rejected_without_echo(self):
        settings = HysteriaSettings()
        self.assertTrue(settings.auth)
        generated = ProxySettings.from_dict("hysteria", {})
        self.assertIsInstance(generated, HysteriaSettings)
        self.assertTrue(generated.auth)
        with self.assertRaises(ValidationError) as caught:
            HysteriaSettings(auth="  ")
        msgs = [item["msg"] for item in caught.exception.errors()]
        self.assertTrue(any("Hysteria auth is required" in msg for msg in msgs))
        self.assertFalse(any("  " in item["msg"] for item in caught.exception.errors()))


class InboundTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def test_resolve_and_include_users_not_clients(self):
        from app.db.models import Proxy, User

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18091)
        resolved = loaded.inbounds_by_tag["hy2"]
        self.assertEqual(resolved["network"], "hysteria")
        self.assertEqual(resolved["tls"], "tls")
        self.assertIn("hy.example", resolved["sni"])
        self.assertNotIn("masquerade", resolved)
        self.assertNotIn("masquerade", json.dumps(resolved))

        stored = {"auth": "s3cret-auth"}
        self.db.add(Proxy(
            user=User(username="alice", status=UserStatus.active),
            type=ProxyTypes.Hysteria,
            settings=stored,
        ))
        self.db.commit()

        @contextmanager
        def use_test_db():
            yield self.db

        with patch.object(xray_config, "GetDB", use_test_db):
            generated = loaded.include_db_users()
        raw = next(item for item in generated["inbounds"] if item.get("tag") == "hy2")
        self.assertEqual(raw["streamSettings"]["method"], "hysteria")
        self.assertNotIn("clients", raw["settings"])
        users = raw["settings"]["users"]
        self.assertEqual(users[0]["auth"], "s3cret-auth")
        self.assertTrue(users[0]["email"].endswith(".alice"))
        self.assertEqual(set(users[0]), {"email", "auth"})


class SubscriptionTests(unittest.TestCase):
    def test_hy2_json_and_legacy_clients_omit(self):
        from app.subscription.clash import ClashMetaConfiguration
        from app.subscription.share import _project_host
        from app.subscription.singbox import SingBoxConfiguration
        from app.subscription.v2ray import V2rayJsonConfig, V2rayShareLink

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18092)
        projected = _project_host(loaded.inbounds_by_tag["hy2"], cache_host(), {})
        address = projected.pop("address")
        settings = {"auth": "s3cret-auth"}

        share = V2rayShareLink()
        share.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        self.assertEqual(len(share.links), 1)
        link = share.links[0]
        self.assertTrue(link.startswith("hy2://"))
        self.assertIn(quote("s3cret-auth", safe=""), link)
        self.assertIn("sni=hy.example", link)
        self.assertNotIn("masquerade", link)
        self.assertNotIn("dir", link)

        native = V2rayJsonConfig()
        native.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        rendered = json.loads(native.render())
        outbound = next(item for item in rendered[0]["outbounds"] if item.get("tag") == "proxy")
        self.assertEqual(outbound["protocol"], "hysteria")
        self.assertEqual(outbound["streamSettings"]["method"], "hysteria")
        self.assertEqual(outbound["streamSettings"]["hysteriaSettings"]["auth"], "s3cret-auth")
        self.assertNotIn("masquerade", json.dumps(outbound))
        self.assertNotIn("network", outbound["streamSettings"])

        clash = ClashMetaConfiguration()
        clash.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        self.assertEqual(clash.data["proxies"], [])

        box = SingBoxConfiguration()
        before = list(box.config.get("outbounds") or [])
        box.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        self.assertFalse(any(item.get("type") == "hysteria" for item in box.config["outbounds"]))
        self.assertEqual(len(box.config["outbounds"]), len(before))

        xray_bin = os.environ.get("XRAY_EXECUTABLE_PATH") or "/usr/local/bin/xray"
        if os.path.isfile(xray_bin) and os.access(xray_bin, os.X_OK):
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
                json.dump(rendered[0], handle)
                path = handle.name
            try:
                completed = subprocess.run(
                    [xray_bin, "run", "-test", "-config", path],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(completed.returncode, 0, completed.stderr or completed.stdout)
            finally:
                os.unlink(path)

    def test_finalmask_udp_idle_alpn_and_hy2_uri_projection(self):
        from urllib.parse import parse_qs, urlparse

        from app.subscription.share import _project_host
        from app.subscription.v2ray import V2rayJsonConfig, V2rayShareLink

        inbound = hysteria_inbound()
        inbound["streamSettings"]["tlsSettings"]["alpn"] = ["h3"]
        inbound["streamSettings"]["hysteriaSettings"]["udpIdleTimeout"] = 45
        inbound["streamSettings"]["finalmask"] = {
            "udp": [
                {"type": "filter", "settings": {"allowedSourceIPs": ["10.0.0.0/8"]}},
                {"type": "salamander", "settings": {"password": "obfs-secret"}},
            ],
            "quicParams": {
                "congestion": "bbr",
                "udpHop": {"ports": "20000-30000", "interval": 30},
            },
        }

        loaded = xray_config.XRayConfig(minimal_config([inbound]), api_port=18094)
        resolved = loaded.inbounds_by_tag["hy2"]
        self.assertEqual(resolved["alpn"], "h3")
        self.assertEqual(resolved["udp_idle_timeout"], 45)
        self.assertEqual(
            resolved["finalmask"]["udp"],
            [{"type": "salamander", "settings": {"password": "obfs-secret"}}],
        )

        projected = _project_host(resolved, cache_host(address=["2001:db8::1"]), {})
        self.assertEqual(projected["alpn"], "h3")
        self.assertEqual(projected["udp_idle_timeout"], 45)
        address = projected.pop("address")
        settings = {"auth": "s3cret-auth"}

        share = V2rayShareLink()
        share.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        parsed = urlparse(share.links[0])
        query = parse_qs(parsed.query)
        self.assertEqual(parsed.scheme, "hy2")
        self.assertEqual(parsed.hostname, "2001:db8::1")
        self.assertEqual(parsed.port, 11451)
        self.assertEqual(query["alpn"], ["h3"])
        self.assertEqual(query["obfs"], ["salamander"])
        self.assertEqual(query["obfs-password"], ["obfs-secret"])
        self.assertEqual(query["mport"], ["20000-30000"])

        native = V2rayJsonConfig()
        native.add(remark="node", address=address, inbound=dict(projected), settings=settings)
        outbound = json.loads(native.render())[0]["outbounds"][0]
        self.assertEqual(outbound["streamSettings"]["tlsSettings"]["alpn"], ["h3"])
        self.assertEqual(outbound["streamSettings"]["hysteriaSettings"]["udpIdleTimeout"], 45)
        self.assertEqual(
            outbound["streamSettings"]["finalmask"],
            {
                "udp": [{"type": "salamander", "settings": {"password": "obfs-secret"}}],
                "quicParams": {
                    "congestion": "bbr",
                    "udpHop": {"ports": "20000-30000", "interval": 30},
                },
            },
        )

        # Host finalmask={} clears finalmask; host alpn overrides inbound alpn
        cleared = _project_host(resolved, cache_host(alpn="h2", finalmask={}), {})
        self.assertEqual(cleared["alpn"], "h2")
        cleared_addr = cleared.pop("address")
        cleared_json = V2rayJsonConfig()
        cleared_json.add(remark="node", address=cleared_addr, inbound=dict(cleared), settings=settings)
        cleared_out = json.loads(cleared_json.render())[0]["outbounds"][0]
        self.assertEqual(cleared_out["streamSettings"]["tlsSettings"]["alpn"], ["h2"])
        self.assertNotIn("finalmask", cleared_out["streamSettings"])

        # Gecko packetSize stays in v2ray-json finalmask but is not downgraded to plain hy2:// obfs
        gecko = _project_host(
            resolved,
            cache_host(
                finalmask={
                    "udp": [{"type": "salamander", "settings": {"password": "obfs-secret", "packetSize": "100-200"}}],
                }
            ),
            {},
        )
        gecko_addr = gecko.pop("address")
        gecko_link = V2rayShareLink()
        gecko_link.add(remark="node", address=gecko_addr, inbound=dict(gecko), settings=settings)
        self.assertNotIn("obfs=", gecko_link.links[0])
        gecko_json = V2rayJsonConfig()
        gecko_json.add(remark="node", address=gecko_addr, inbound=dict(gecko), settings=settings)
        gecko_out = json.loads(gecko_json.render())[0]["outbounds"][0]
        self.assertEqual(
            gecko_out["streamSettings"]["finalmask"]["udp"][0]["settings"]["packetSize"],
            "100-200",
        )


class OperationsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def _load_operations(self):
        import sys
        import types
        import app.utils.concurrency as concurrency
        import xray_api.exceptions as xray_exc

        node_mod = types.ModuleType("app.xray.node")
        node_mod.XRayNode = object
        sys.modules["app.xray.node"] = node_mod
        xray.exc = xray_exc
        with patch.object(concurrency, "threaded_function", lambda fn: fn):
            return load_file("tests.hysteria_operations", "app/xray/operations.py")

    def test_add_user_uses_grpc_for_hysteria_without_restart(self):
        from app.db.models import Proxy, User
        from xray_api.types.account import HysteriaAccount

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18093)
        user = User(username="alice", status=UserStatus.active)
        self.db.add(Proxy(user=user, type=ProxyTypes.Hysteria, settings={"auth": "s3cret-auth"}))
        self.db.commit()
        self.db.refresh(user)

        operations = self._load_operations()

        main_calls = []
        node_calls = []
        restarted = []
        node_restarted = []

        xray.config = loaded
        xray.api = SimpleNamespace(
            add_inbound_user=lambda tag, user, timeout=None: main_calls.append((tag, user)) or True,
        )
        xray.nodes = {
            7: SimpleNamespace(
                connected=True,
                started=True,
                api=SimpleNamespace(
                    add_inbound_user=lambda tag, user, timeout=None: node_calls.append((tag, user)) or True,
                ),
            )
        }
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))
        operations.restart_node = lambda node_id, config=None: node_restarted.append((node_id, config))

        fake_user = SimpleNamespace(
            inbounds={ProxyTypes.Hysteria: ["hy2"]},
            proxies={ProxyTypes.Hysteria: HysteriaSettings(auth="s3cret-auth")},
        )

        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user):
            operations.add_user(SimpleNamespace(id=user.id, username="alice"))

        self.assertEqual(restarted, [])
        self.assertEqual(node_restarted, [])
        self.assertEqual(len(main_calls), 1)
        self.assertEqual(len(node_calls), 1)
        tag, account = main_calls[0]
        self.assertEqual(tag, "hy2")
        self.assertIsInstance(account, HysteriaAccount)
        self.assertEqual(account.email, f"{user.id}.alice")
        self.assertEqual(account.auth, "s3cret-auth")
        self.assertEqual(account.message.type, "xray.proxy.hysteria.account.Account")
        self.assertIn(b"s3cret-auth", account.message.value)

    def test_add_user_falls_back_to_restart_only_on_unsupported_target(self):
        from app.db.models import Proxy, User
        from xray_api.exceptions import UnknownError

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18094)
        user = User(username="alice", status=UserStatus.active)
        self.db.add(Proxy(user=user, type=ProxyTypes.Hysteria, settings={"auth": "s3cret-auth"}))
        self.db.commit()
        self.db.refresh(user)

        operations = self._load_operations()
        restarted = []
        node_restarted = []

        def unsupported(*args, **kwargs):
            raise UnknownError("unknown type: xray.proxy.hysteria.account.Account")

        xray.config = loaded
        xray.api = SimpleNamespace(add_inbound_user=lambda **kwargs: True)
        xray.nodes = {
            9: SimpleNamespace(
                connected=True,
                started=True,
                api=SimpleNamespace(add_inbound_user=unsupported),
            )
        }
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))
        operations.restart_node = lambda node_id, config=None: node_restarted.append((node_id, config))

        fake_user = SimpleNamespace(
            inbounds={ProxyTypes.Hysteria: ["hy2"]},
            proxies={ProxyTypes.Hysteria: HysteriaSettings(auth="s3cret-auth")},
        )

        @contextmanager
        def use_test_db():
            yield self.db

        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user), \
                patch.object(xray_config, "GetDB", use_test_db):
            operations.add_user(SimpleNamespace(id=user.id, username="alice"))

        # Main core succeeded via gRPC; only the unsupported node restarted
        self.assertEqual(restarted, [])
        self.assertEqual(len(node_restarted), 1)
        self.assertEqual(node_restarted[0][0], 9)

    def test_update_user_removing_hysteria_uses_grpc_and_falls_back_if_unsupported(self):
        from app.db.models import Proxy, User
        from xray_api.exceptions import UnknownError

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18095)
        user = User(username="bob", status=UserStatus.active)
        proxy = Proxy(user=user, type=ProxyTypes.Hysteria, settings={"auth": "bob-auth"})
        self.db.add(proxy)
        self.db.commit()
        self.db.refresh(user)

        @contextmanager
        def use_test_db():
            yield self.db

        with patch.object(xray_config, "GetDB", use_test_db):
            loaded.include_db_users()
        self.assertIn(f"{user.id}.bob", loaded._last_hysteria_emails)

        self.db.delete(proxy)
        self.db.commit()

        operations = self._load_operations()
        removed = []
        restarted = []
        xray.config = loaded
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda tag, email, timeout=None: removed.append((tag, email)) or True,
        )
        xray.nodes = {}
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))

        fake_user = SimpleNamespace(inbounds={}, proxies={})
        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user):
            operations.update_user(SimpleNamespace(id=user.id, username="bob"))

        self.assertEqual(removed, [("hy2", f"{user.id}.bob")])
        self.assertEqual(restarted, [])
        self.assertNotIn(f"{user.id}.bob", loaded._last_hysteria_emails)

        # If gRPC returns UnknownError on a user that had hysteria, fallback restarts core
        loaded._last_hysteria_emails.add(f"{user.id}.bob")
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda **kwargs: (_ for _ in ()).throw(
                UnknownError("app/proxyman/command: proxy is not a UserManager")
            )
        )
        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user), \
                patch.object(xray_config, "GetDB", use_test_db):
            operations.update_user(SimpleNamespace(id=user.id, username="bob"))
        self.assertEqual(len(restarted), 1)
        raw = next(item for item in restarted[0]["inbounds"] if item.get("tag") == "hy2")
        self.assertEqual(raw["settings"]["users"], [])

        # Updating a non-hysteria user afterwards must not restart the core
        restarted.clear()
        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user), \
                patch.object(xray_config, "GetDB", use_test_db):
            operations.update_user(SimpleNamespace(id=user.id, username="bob"))
        self.assertEqual(restarted, [])

    def test_remove_user_detached_after_delete_uses_grpc_and_fallback(self):
        from app.db.models import Proxy, User
        from xray_api.exceptions import UnknownError

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18096)
        session = Session(self.engine)
        user = User(username="carol", status=UserStatus.active)
        session.add(Proxy(user=user, type=ProxyTypes.Hysteria, settings={"auth": "carol-auth"}))
        session.commit()
        user_id = user.id

        @contextmanager
        def use_test_db():
            s = Session(self.engine)
            try:
                yield s
            finally:
                s.close()

        with patch.object(xray_config, "GetDB", use_test_db):
            loaded.include_db_users()

        # Delete user and close session before background task runs (detached ORM instance)
        session.delete(user)
        session.commit()
        session.close()

        operations = self._load_operations()
        removed = []
        restarted = []
        xray.config = loaded
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda tag, email, timeout=None: removed.append((tag, email)) or True,
        )
        xray.nodes = {}
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))

        operations.remove_user(user)
        self.assertEqual(removed, [("hy2", f"{user_id}.carol")])
        self.assertEqual(restarted, [])
        self.assertNotIn(f"{user_id}.carol", loaded._last_hysteria_emails)

        # Fallback path when gRPC fails with UnknownError on detached user
        loaded._last_hysteria_emails.add(f"{user_id}.carol")
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda **kwargs: (_ for _ in ()).throw(
                UnknownError("app/proxyman/command: proxy is not a UserManager")
            )
        )
        with patch.object(xray_config, "GetDB", use_test_db):
            operations.remove_user(user)
        self.assertEqual(len(restarted), 1)
        raw = next(item for item in restarted[0]["inbounds"] if item.get("tag") == "hy2")
        self.assertEqual(raw["settings"]["users"], [])
        self.assertNotIn(f"{user_id}.carol", loaded._last_hysteria_emails)

    def test_review_users_commits_expired_status_before_hysteria_remove(self):
        from datetime import datetime
        from app.db.models import Proxy, User

        loaded = xray_config.XRayConfig(minimal_config([hysteria_inbound()]), api_port=18097)
        user = User(
            username="dave",
            status=UserStatus.active,
            expire=int(datetime.utcnow().timestamp()) - 60,
        )
        self.db.add(Proxy(user=user, type=ProxyTypes.Hysteria, settings={"auth": "dave-auth"}))
        self.db.commit()
        self.db.refresh(user)

        @contextmanager
        def use_fresh_db():
            s = Session(self.engine)
            try:
                yield s
            finally:
                s.close()

        with patch.object(xray_config, "GetDB", use_fresh_db):
            loaded.include_db_users()

        operations = self._load_operations()
        removed = []
        restarted = []
        xray.config = loaded
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda tag, email, timeout=None: removed.append((tag, email)) or True,
        )
        xray.nodes = {}
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))
        xray.operations = operations

        app.scheduler = SimpleNamespace(add_job=lambda *args, **kwargs: None)
        review_users = load_file("tests.hysteria_review_users", "app/jobs/review_users.py")

        with patch.object(review_users, "GetDB", use_fresh_db), \
                patch.object(xray_config, "GetDB", use_fresh_db), \
                patch.object(review_users.UserResponse, "model_validate", return_value=SimpleNamespace()), \
                patch.object(review_users.report, "status_change"):
            review_users.review()

        self.assertEqual(removed, [("hy2", f"{user.id}.dave")])
        self.assertEqual(restarted, [])


class MigrationTests(unittest.TestCase):
    def test_mysql_enum_uses_sqlalchemy_member_names(self):
        migration = load_file(
            "tests.hysteria_migration",
            "app/db/migrations/versions/e5f607a8b9c0_add_proxy_type_hysteria.py",
        )
        executed = []
        fake_bind = SimpleNamespace(
            dialect=SimpleNamespace(name="mysql"),
            execute=lambda stmt: SimpleNamespace(scalar=lambda: 0),
        )
        fake_op = SimpleNamespace(
            get_bind=lambda: fake_bind,
            execute=lambda sql: executed.append(sql),
        )
        with patch.object(migration, "op", fake_op):
            migration.upgrade()
            migration.downgrade()

        self.assertEqual(
            executed[0],
            "ALTER TABLE proxies MODIFY type ENUM('VMess','VLESS','Trojan','Shadowsocks','Hysteria') NOT NULL",
        )
        self.assertEqual(
            executed[1],
            "ALTER TABLE proxies MODIFY type ENUM('VMess','VLESS','Trojan','Shadowsocks') NOT NULL",
        )


if __name__ == "__main__":
    unittest.main()
