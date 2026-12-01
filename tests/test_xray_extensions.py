import base64
import json
import sys
import types
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from tests.hwid_support import Base, load_file
import app
from app import xray
from app.models.proxy import (
    ProxyTypes,
    ShadowsocksSettings,
    ss2022_user_key,
    validate_ech_config_list,
    validate_pinned_peer_cert_sha256,
)
from app.models.user import UserStatus

app.__version__ = "test"
xray_config = load_file("tests.ext_xray_config", "app/xray/config.py")
ech_migration = load_file(
    "tests.ext_ech_migration",
    "app/db/migrations/versions/f6a7b8c9d0e1_add_host_tls_ech_pinning.py",
)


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
        "ech_config_list": None,
        "pinned_peer_cert_sha256": None,
    }
    values.update(kwargs)
    return values


class Shadowsocks2022Tests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def test_key_derivation_and_verbatim_base64(self):
        exact16 = base64.b64encode(b"0123456789abcdef").decode()
        self.assertEqual(ss2022_user_key(exact16, "2022-blake3-aes-128-gcm"), exact16)
        derived16 = ss2022_user_key("plain-password", "2022-blake3-aes-128-gcm")
        self.assertEqual(len(base64.b64decode(derived16)), 16)
        derived32 = ss2022_user_key("plain-password", "2022-blake3-aes-256-gcm")
        self.assertEqual(len(base64.b64decode(derived32)), 32)
        self.assertEqual(
            derived32,
            ss2022_user_key("plain-password", "2022-blake3-chacha20-poly1305"),
        )

    def test_inbound_users_subscriptions_and_operations(self):
        from app.db.models import Proxy, User
        from app.subscription.clash import ClashConfiguration, ClashMetaConfiguration
        from app.subscription.outline import OutlineConfiguration
        from app.subscription.share import _project_host
        from app.subscription.singbox import SingBoxConfiguration
        from app.subscription.v2ray import V2rayJsonConfig, V2rayShareLink

        server_psk = base64.b64encode(b"server-key-16byt").decode()
        ss2022_inbound = {
            "tag": "ss2022",
            "protocol": "shadowsocks",
            "port": 8388,
            "settings": {
                "method": "2022-blake3-aes-128-gcm",
                "password": server_psk,
                "network": "tcp,udp",
                "users": [],
            },
        }
        loaded = xray_config.XRayConfig(minimal_config([ss2022_inbound]), api_port=18110)
        resolved = loaded.inbounds_by_tag["ss2022"]
        self.assertEqual(resolved["ss2022_method"], "2022-blake3-aes-128-gcm")
        self.assertEqual(resolved["ss2022_password"], server_psk)

        user = User(username="alice", status=UserStatus.active)
        self.db.add(
            Proxy(
                user=user,
                type=ProxyTypes.Shadowsocks,
                settings={"password": "alice-secret", "method": "chacha20-ietf-poly1305"},
            )
        )
        self.db.commit()
        self.db.refresh(user)

        @contextmanager
        def use_test_db():
            yield self.db

        with patch.object(xray_config, "GetDB", use_test_db):
            generated = loaded.include_db_users()

        raw = next(item for item in generated["inbounds"] if item.get("tag") == "ss2022")
        expected_user_psk = ss2022_user_key("alice-secret", "2022-blake3-aes-128-gcm")
        self.assertNotIn("clients", raw["settings"])
        self.assertEqual(
            raw["settings"]["users"],
            [{"email": f"{user.id}.alice", "password": expected_user_psk}],
        )
        self.assertIn(f"{user.id}.alice", loaded._last_reload_emails)

        projected = _project_host(resolved, cache_host(), {})
        address = projected.pop("address")
        user_settings = {"password": "alice-secret", "method": "chacha20-ietf-poly1305"}
        expected_client_password = f"{server_psk}:{expected_user_psk}"

        share = V2rayShareLink()
        share.add("node", address, dict(projected), user_settings)
        encoded = share.links[0].split("://", 1)[1].split("@", 1)[0]
        self.assertEqual(
            base64.b64decode(encoded).decode(),
            f"2022-blake3-aes-128-gcm:{expected_client_password}",
        )

        native = V2rayJsonConfig()
        native.add("node", address, dict(projected), user_settings)
        ss_server = json.loads(native.render())[0]["outbounds"][0]["settings"]["servers"][0]
        self.assertEqual(ss_server["method"], "2022-blake3-aes-128-gcm")
        self.assertEqual(ss_server["password"], expected_client_password)

        box = SingBoxConfiguration()
        box.add("node", address, dict(projected), user_settings)
        ss_box = next(item for item in box.config["outbounds"] if item.get("type") == "shadowsocks")
        self.assertEqual(ss_box["method"], "2022-blake3-aes-128-gcm")
        self.assertEqual(ss_box["password"], expected_client_password)

        meta = ClashMetaConfiguration()
        meta.add("node", address, dict(projected), user_settings)
        self.assertEqual(meta.data["proxies"][0]["cipher"], "2022-blake3-aes-128-gcm")
        self.assertEqual(meta.data["proxies"][0]["password"], expected_client_password)

        legacy = ClashConfiguration()
        legacy.add("node", address, dict(projected), user_settings)
        self.assertEqual(legacy.data["proxies"], [])

        outline = OutlineConfiguration()
        outline.add("node", address, dict(projected), user_settings)
        self.assertEqual(outline.config["method"], "2022-blake3-aes-128-gcm")
        self.assertEqual(outline.config["password"], expected_client_password)

        import app.utils.concurrency as concurrency
        import xray_api.exceptions as xray_exc
        from xray_api.types.account import Shadowsocks2022Account

        node_mod = types.ModuleType("app.xray.node")
        node_mod.XRayNode = object
        sys.modules["app.xray.node"] = node_mod
        xray.exc = xray_exc
        with patch.object(concurrency, "threaded_function", lambda fn: fn):
            operations = load_file("tests.ext_operations", "app/xray/operations.py")

        grpc_calls = []
        restarted = []
        xray.config = loaded
        xray.api = SimpleNamespace(
            add_inbound_user=lambda tag, user, timeout=None: grpc_calls.append((tag, user)) or True,
        )
        xray.nodes = {}
        xray.core = SimpleNamespace(restart=lambda config: restarted.append(config))

        fake_user = SimpleNamespace(
            inbounds={ProxyTypes.Shadowsocks: ["ss2022"]},
            proxies={ProxyTypes.Shadowsocks: ShadowsocksSettings(password="alice-secret")},
        )
        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user):
            operations.add_user(SimpleNamespace(id=user.id, username="alice"))

        self.assertEqual(restarted, [])
        self.assertEqual(len(grpc_calls), 1)
        tag, account = grpc_calls[0]
        self.assertEqual(tag, "ss2022")
        self.assertIsInstance(account, Shadowsocks2022Account)
        self.assertEqual(account.email, f"{user.id}.alice")
        self.assertEqual(account.key, expected_user_psk)
        self.assertEqual(account.message.type, "xray.proxy.shadowsocks_2022.Account")
        self.assertIn(expected_user_psk.encode(), account.message.value)

        # Fallback restart when Xray reports non-UserManager (e.g. empty SS-2022 inbound on first user)
        xray.api = SimpleNamespace(
            add_inbound_user=lambda **kwargs: (_ for _ in ()).throw(
                xray_exc.UnknownError("app/proxyman/command: proxy is not a UserManager")
            )
        )
        with patch.object(operations.UserResponse, "model_validate", return_value=fake_user), \
                patch.object(xray_config, "GetDB", use_test_db):
            operations.add_user(SimpleNamespace(id=user.id, username="alice"))
        self.assertEqual(len(restarted), 1)

        # Removing an unrelated user when SS-2022 inbound is not a UserManager must NOT restart core
        restarted.clear()
        xray.api = SimpleNamespace(
            remove_inbound_user=lambda **kwargs: (_ for _ in ()).throw(
                xray_exc.UnknownError("app/proxyman/command: proxy is not a UserManager")
            )
        )
        operations.remove_user(SimpleNamespace(id=999, username="vless-only", proxies=[]))
        self.assertEqual(restarted, [])

        # Verify SS-2022 lowercase error messages map to EmailExistsError / EmailNotFoundError
        exists_err = xray_exc.RelatedError(
            SimpleNamespace(details=lambda: "proxy/shadowsocks_2022: user 1.alice already exists")
        )
        not_found_err = xray_exc.RelatedError(
            SimpleNamespace(details=lambda: "proxy/shadowsocks_2022: user 1.alice not found")
        )
        self.assertIsInstance(exists_err, xray_exc.EmailExistsError)
        self.assertEqual(exists_err.email, "1.alice")
        self.assertIsInstance(not_found_err, xray_exc.EmailNotFoundError)
        self.assertEqual(not_found_err.email, "1.alice")


class EchPinningAndFingerprintTests(unittest.TestCase):
    def test_validators(self):
        self.assertEqual(
            validate_ech_config_list("  https://1.1.1.1/dns-query  "),
            "https://1.1.1.1/dns-query",
        )
        self.assertIsNone(validate_ech_config_list("   "))
        with self.assertRaises(ValueError):
            validate_ech_config_list("bad\nvalue")

        sample = "E8:E2:D3:87:FD:BF:FE:B3:8E:9C:90:65:CF:30:A9:7E:E2:3C:0E:3D:32:EE:6F:78:FF:AE:40:96:6B:EF:CC:C9"
        normalized = sample.replace(":", "").lower()
        self.assertEqual(validate_pinned_peer_cert_sha256(sample), normalized)
        self.assertEqual(
            validate_pinned_peer_cert_sha256(f"{sample}, {normalized}"),
            f"{normalized},{normalized}",
        )
        with self.assertRaises(ValueError):
            validate_pinned_peer_cert_sha256("not-a-hash")

    def test_inbound_extraction_projection_and_exports(self):
        from app.subscription.share import _project_host
        from app.subscription.v2ray import V2rayJsonConfig, V2rayShareLink

        cert_hash = "e8e2d387fdbffeb38e9c9065cf30a97ee23c0e3d32ee6f78ffae40966befccc9"
        vless_tls = {
            "tag": "vless-tls",
            "protocol": "vless",
            "port": 443,
            "settings": {"decryption": "none"},
            "streamSettings": {
                "network": "ws",
                "security": "tls",
                "tlsSettings": {
                    "serverName": "cdn.example",
                    "fingerprint": "firefox",
                    "echServerKeys": "TOP-SECRET-SERVER-KEY",
                    "echConfigList": "https://1.1.1.1/dns-query",
                    "pinnedPeerCertSha256": cert_hash,
                },
            },
        }
        vless_reality = {
            "tag": "vless-reality",
            "protocol": "vless",
            "port": 8443,
            "settings": {"decryption": "none"},
            "streamSettings": {
                "network": "raw",
                "security": "reality",
                "realitySettings": {
                    "serverNames": ["www.yahoo.com"],
                    "password": "public-key",
                    "shortIds": ["abcd"],
                    "fingerprint": "random",
                },
            },
        }
        loaded = xray_config.XRayConfig(minimal_config([vless_tls, vless_reality]), api_port=18111)
        resolved_tls = loaded.inbounds_by_tag["vless-tls"]
        self.assertEqual(resolved_tls["fp"], "firefox")
        self.assertEqual(resolved_tls["ech_config_list"], "https://1.1.1.1/dns-query")
        self.assertEqual(resolved_tls["pinned_peer_cert_sha256"], cert_hash)
        self.assertNotIn("TOP-SECRET-SERVER-KEY", json.dumps(resolved_tls))
        self.assertEqual(loaded.inbounds_by_tag["vless-reality"]["fp"], "random")

        projected = _project_host(resolved_tls, cache_host(), {})
        address = projected.pop("address")
        settings = {"id": "11111111-1111-1111-1111-111111111111"}

        share = V2rayShareLink()
        share.add("node", address, dict(projected), settings)
        query = parse_qs(urlparse(share.links[0]).query)
        self.assertEqual(query["fp"], ["firefox"])
        self.assertEqual(query["ech"], ["https://1.1.1.1/dns-query"])
        self.assertEqual(query["pcs"], [cert_hash])

        native = V2rayJsonConfig()
        native.add("node", address, dict(projected), settings)
        tls_out = json.loads(native.render())[0]["outbounds"][0]["streamSettings"]["tlsSettings"]
        self.assertEqual(tls_out["fingerprint"], "firefox")
        self.assertEqual(tls_out["echConfigList"], "https://1.1.1.1/dns-query")
        self.assertEqual(tls_out["pinnedPeerCertSha256"], cert_hash)

        # Host override wins over inbound
        overridden = _project_host(
            resolved_tls,
            cache_host(ech_config_list="udp://1.1.1.1", pinned_peer_cert_sha256="a" * 64),
            {},
        )
        self.assertEqual(overridden["ech_config_list"], "udp://1.1.1.1")
        self.assertEqual(overridden["pinned_peer_cert_sha256"], "a" * 64)

    def test_ech_pinning_migration_round_trip(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        with engine.begin() as connection:
            connection.execute(
                text(
                    "CREATE TABLE hosts (id INTEGER PRIMARY KEY, remark VARCHAR(256) NOT NULL, "
                    "address VARCHAR(256) NOT NULL, inbound_tag VARCHAR(256) NOT NULL)"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO hosts (id, remark, address, inbound_tag) "
                    "VALUES (1, 'r', '203.0.113.10', 'VLESS')"
                )
            )
            with Operations.context(MigrationContext.configure(connection)):
                ech_migration.upgrade()
                cols = {col["name"] for col in inspect(connection).get_columns("hosts")}
                self.assertIn("ech_config_list", cols)
                self.assertIn("pinned_peer_cert_sha256", cols)
                ech_migration.downgrade()
            cols = {col["name"] for col in inspect(connection).get_columns("hosts")}
            self.assertNotIn("ech_config_list", cols)
            self.assertNotIn("pinned_peer_cert_sha256", cols)


class DefaultConfigAndSubscriptionPageTests(unittest.TestCase):
    def test_default_xray_config_uses_vless_not_legacy_shadowsocks(self):
        loaded = xray_config.XRayConfig("xray_config.json", api_port=18112)
        protocols = [item["protocol"] for item in loaded.inbounds]
        self.assertIn("vless", protocols)
        self.assertNotIn("shadowsocks", protocols)
        vless_inbound = next(item for item in loaded.inbounds if item["protocol"] == "vless")
        self.assertEqual(vless_inbound["network"], "raw")

    def test_subscription_page_template_renders_visible_and_hidden_links(self):
        from app.models.user import UserDataLimitResetStrategy
        from app.templates import render_template

        fake_user = SimpleNamespace(
            username="alice",
            status=UserStatus.active,
            used_traffic=512 * 1024 * 1024,
            lifetime_used_traffic=1024 * 1024 * 1024,
            data_limit=10 * 1024 * 1024 * 1024,
            data_limit_reset_strategy=UserDataLimitResetStrategy.month,
            expire=None,
            links=["vless://11111111-1111-1111-1111-111111111111@203.0.113.10:443#Test%20Node"],
        )
        visible_html = render_template(
            "subscription/index.html",
            {
                "user": fake_user,
                "links_hidden": False,
                "profile_title": "Marzban",
                "support_url": "https://t.me/",
                "subscription_url": "https://panel.example/sub/token123",
                "hwid_enabled": True,
            },
        )
        self.assertIn("alice", visible_html)
        self.assertNotIn("UserStatus.active", visible_html)
        self.assertIn("status-active", visible_html)
        self.assertNotIn('data-i18n="support"', visible_html)
        self.assertIn("INCY", visible_html)
        self.assertIn("platformSelect", visible_html)
        self.assertIn("https://panel.example/sub/token123", visible_html)
        self.assertIn("vless://11111111-1111-1111-1111-111111111111@203.0.113.10:443#Test%20Node", visible_html)

        hidden_html = render_template(
            "subscription/index.html",
            {
                "user": fake_user,
                "links_hidden": True,
                "profile_title": "Marzban",
                "support_url": "",
                "subscription_url": "https://panel.example/sub/token123",
                "hwid_enabled": True,
            },
        )
        self.assertNotIn("vless://11111111-1111-1111-1111-111111111111", hidden_html)
        self.assertIn("hwidNotice", hidden_html)


if __name__ == "__main__":
    unittest.main()
