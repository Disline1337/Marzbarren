import base64
import copy
import json
import urllib.parse as urlparse
from random import choice
from typing import Optional, Union
from urllib.parse import quote, urlencode
from uuid import UUID

from jinja2.exceptions import TemplateNotFound

from app.subscription.funcs import get_grpc_gun, get_grpc_multi
from app.models.proxy import (
    resolve_shadowsocks_settings,
    supports_vless_flow,
    validate_xhttp_extra,
)
from app.templates import render_template
from app.utils.helpers import UUIDEncoder
from config import (
    EXTERNAL_CONFIG,
    GRPC_USER_AGENT_TEMPLATE,
    MUX_TEMPLATE,
    USER_AGENT_TEMPLATE,
    V2RAY_SETTINGS_TEMPLATE,
    V2RAY_SUBSCRIPTION_TEMPLATE,
)


class V2rayShareLink(str):
    def __init__(self):
        self.links = []

    def add_link(self, link):
        self.links.append(link)

    def render(self, reverse=False):
        if EXTERNAL_CONFIG:
            self.links.append(EXTERNAL_CONFIG)
        if reverse:
            self.links.reverse()
        return self.links

    def add(self, remark: str, address: str, inbound: dict, settings: dict):
        if inbound.get("mldsa65Verify") and inbound.get("protocol") != "vless":
            return
        net = inbound["network"]
        if net == "raw":
            net = "tcp"
        elif net == "splithttp":
            net = "xhttp"
        multi_mode = inbound.get("multiMode", False)
        old_path: str = inbound["path"]

        if net in ["grpc", "gun"]:
            if multi_mode:
                path = get_grpc_multi(old_path)
            else:
                path = get_grpc_gun(old_path)
            if old_path.startswith("/"):
                path = quote(path, safe="-_.!~*'()")
        else:
            path = old_path
        xhttp_extra = inbound.get("xhttp_extra")
        mode = inbound.get("mode", "auto")

        if inbound["protocol"] == "vmess":
            link = self.vmess(
                remark=remark,
                address=address,
                port=inbound["port"],
                id=settings["id"],
                net=net,
                tls=inbound["tls"],
                sni=inbound.get("sni", ""),
                fp=inbound.get("fp", ""),
                alpn=inbound.get("alpn", ""),
                pbk=inbound.get("pbk", ""),
                sid=inbound.get("sid", ""),
                spx=inbound.get("spx", ""),
                host=inbound["host"],
                path=path,
                type=inbound["header_type"],
                ais=inbound.get("ais", ""),
                fs=inbound.get("fragment_setting", ""),
                multiMode=multi_mode,
                sc_max_each_post_bytes=inbound.get('scMaxEachPostBytes', 1000000),
                sc_max_concurrent_posts=inbound.get('scMaxConcurrentPosts', 100),
                sc_min_posts_interval_ms=inbound.get('scMinPostsIntervalMs', 30),
                x_padding_bytes=inbound.get("xPaddingBytes", "100-1000"),
                mode=inbound.get("mode", "auto"),
                noGRPCHeader=inbound.get("noGRPCHeader", False),
                heartbeatPeriod=inbound.get("heartbeatPeriod", 0),
                keepAlivePeriod=inbound.get("keepAlivePeriod", 0),
                xmux=inbound.get("xmux", {}),
                xhttp_extra=xhttp_extra,
                ech=inbound.get("ech_config_list") or "",
                pcs=inbound.get("pinned_peer_cert_sha256") or "",
            )

        elif inbound["protocol"] == "vless":
            link = self.vless(
                remark=remark,
                address=address,
                port=inbound["port"],
                id=settings["id"],
                flow=settings.get("flow", "") if supports_vless_flow(inbound) else "",
                net=net,
                tls=inbound["tls"],
                sni=inbound.get("sni", ""),
                fp=inbound.get("fp", ""),
                alpn=inbound.get("alpn", ""),
                pbk=inbound.get("pbk", ""),
                sid=inbound.get("sid", ""),
                spx=inbound.get("spx", ""),
                host=inbound["host"],
                path=path,
                type=inbound["header_type"],
                ais=inbound.get("ais", ""),
                fs=inbound.get("fragment_setting", ""),
                multiMode=multi_mode,
                sc_max_each_post_bytes=inbound.get('scMaxEachPostBytes', 1000000),
                sc_max_concurrent_posts=inbound.get('scMaxConcurrentPosts', 100),
                sc_min_posts_interval_ms=inbound.get('scMinPostsIntervalMs', 30),
                x_padding_bytes=inbound.get("xPaddingBytes", "100-1000"),
                mode=inbound.get("mode", "auto"),
                noGRPCHeader=inbound.get("noGRPCHeader", False),
                heartbeatPeriod=inbound.get("heartbeatPeriod", 0),
                keepAlivePeriod=inbound.get("keepAlivePeriod", 0),
                xmux=inbound.get("xmux", {}),
                encryption=inbound.get("vless_encryption") or "none",
                pqv=inbound.get("mldsa65Verify") or "",
                xhttp_extra=xhttp_extra,
                ech=inbound.get("ech_config_list") or "",
                pcs=inbound.get("pinned_peer_cert_sha256") or "",
            )

        elif inbound["protocol"] == "trojan":
            link = self.trojan(
                remark=remark,
                address=address,
                port=inbound["port"],
                password=settings["password"],
                flow=settings.get("flow", ""),
                net=net,
                tls=inbound["tls"],
                sni=inbound.get("sni", ""),
                fp=inbound.get("fp", ""),
                alpn=inbound.get("alpn", ""),
                pbk=inbound.get("pbk", ""),
                sid=inbound.get("sid", ""),
                spx=inbound.get("spx", ""),
                host=inbound["host"],
                path=path,
                type=inbound["header_type"],
                ais=inbound.get("ais", ""),
                fs=inbound.get("fragment_setting", ""),
                multiMode=multi_mode,
                sc_max_each_post_bytes=inbound.get('scMaxEachPostBytes', 1000000),
                sc_max_concurrent_posts=inbound.get('scMaxConcurrentPosts', 100),
                sc_min_posts_interval_ms=inbound.get('scMinPostsIntervalMs', 30),
                x_padding_bytes=inbound.get("xPaddingBytes", "100-1000"),
                mode=inbound.get("mode", "auto"),
                noGRPCHeader=inbound.get("noGRPCHeader", False),
                heartbeatPeriod=inbound.get("heartbeatPeriod", 0),
                keepAlivePeriod=inbound.get("keepAlivePeriod", 0),
                xmux=inbound.get("xmux", {}),
                xhttp_extra=xhttp_extra,
                ech=inbound.get("ech_config_list") or "",
                pcs=inbound.get("pinned_peer_cert_sha256") or "",
            )

        elif inbound["protocol"] == "shadowsocks":
            ss_method, ss_password = resolve_shadowsocks_settings(inbound, settings)
            link = self.shadowsocks(
                remark=remark,
                address=address,
                port=inbound["port"],
                password=ss_password,
                method=ss_method,
            )
        elif inbound["protocol"] == "hysteria":
            if inbound.get("tls") != "tls":
                return
            auth = quote(settings["auth"], safe="")
            params = {}
            sni = inbound.get("sni") or ""
            if sni:
                params["sni"] = sni if isinstance(sni, str) else sni[0]
            ais = inbound.get("ais")
            if ais is not None and ais != "":
                params["insecure"] = "1" if ais else "0"
            alpn = inbound.get("alpn")
            if alpn:
                params["alpn"] = alpn if isinstance(alpn, str) else ",".join(alpn)
            pinned_sha256 = inbound.get("pinned_peer_cert_sha256")
            if pinned_sha256:
                params["pinSHA256"] = str(pinned_sha256).split(",")[0].strip()
            finalmask = inbound.get("finalmask")
            if isinstance(finalmask, dict) and finalmask:
                udp_layers = finalmask.get("udp")
                if (
                    isinstance(udp_layers, list)
                    and len(udp_layers) == 1
                    and isinstance(udp_layers[0], dict)
                    and udp_layers[0].get("type") == "salamander"
                ):
                    salamander = udp_layers[0].get("settings")
                    if (
                        isinstance(salamander, dict)
                        and salamander.get("password")
                        and not salamander.get("packetSize")
                    ):
                        params["obfs"] = "salamander"
                        params["obfs-password"] = str(salamander["password"])
                quic_params = finalmask.get("quicParams")
                if isinstance(quic_params, dict):
                    udp_hop = quic_params.get("udpHop")
                    if isinstance(udp_hop, dict) and udp_hop.get("ports"):
                        params["mport"] = str(udp_hop["ports"])
            host = (
                f"[{address}]"
                if ":" in address and not (address.startswith("[") and address.endswith("]"))
                else address
            )
            query = urlencode(params)
            link = f"hy2://{auth}@{host}:{inbound['port']}"
            if query:
                link += f"?{query}"
            link += f"#{quote(remark)}"
        else:
            return

        self.add_link(link=link)

    @classmethod
    def vmess(
            cls,
            remark: str,
            address: str,
            port: int,
            id: Union[str, UUID],
            host="",
            net="tcp",
            path="",
            type="",
            tls="none",
            sni="",
            fp="",
            alpn="",
            pbk="",
            sid="",
            spx="",
            ais="",
            fs="",
            multiMode: bool = False,
            sc_max_each_post_bytes: int = 1000000,
            sc_max_concurrent_posts: int = 100,
            sc_min_posts_interval_ms: int = 30,
            x_padding_bytes: str = "100-1000",
            mode: str = "auto",
            noGRPCHeader: bool = False,
            heartbeatPeriod: int = 0,
            keepAlivePeriod: int = 0,
            xmux: dict = {},
            xhttp_extra: Optional[dict] = None,
            ech: str = "",
            pcs: str = "",
    ):
        payload = {
            "add": address,
            "aid": "0",
            "host": host,
            "id": str(id),
            "net": net,
            "path": path,
            "port": port,
            "ps": remark,
            "scy": "auto",
            "tls": tls,
            "type": type,
            "v": "2",
        }

        if fs:
            payload["fragment"] = fs

        if tls == "tls":
            payload["sni"] = sni
            payload["fp"] = fp
            if alpn:
                payload["alpn"] = alpn
            if fs:
                payload["fragment"] = fs
            if ais:
                payload["allowInsecure"] = 1
            if ech:
                payload["ech"] = ech
            if pcs:
                payload["pcs"] = pcs

        elif tls == "reality":
            payload["sni"] = sni
            payload["fp"] = fp
            payload["pbk"] = pbk
            payload["sid"] = sid
            if spx:
                payload["spx"] = spx

        if net == "grpc":
            if multiMode:
                payload["mode"] = "multi"
            else:
                payload["mode"] = "gun"

        elif net in ("splithttp", "xhttp"):
            payload["net"] = "xhttp"
            payload["path"] = path
            payload["host"] = host
            payload["type"] = mode or "auto"
            if xhttp_extra is not None:
                payload["extra"] = xhttp_extra

        elif net == "ws":
            if heartbeatPeriod:
                payload["heartbeatPeriod"] = heartbeatPeriod

        return (
            "vmess://"
            + base64.b64encode(
                json.dumps(payload, sort_keys=True).encode("utf-8")
            ).decode()
        )

    @classmethod
    def vless(cls,
              remark: str,
              address: str,
              port: int,
              id: Union[str, UUID],
              net='ws',
              path='',
              host='',
              type='',
              flow='',
              tls='none',
              sni='',
              fp='',
              alpn='',
              pbk='',
              sid='',
              spx='',
              ais='',
              fs="",
              multiMode: bool = False,
              sc_max_each_post_bytes: int = 1000000,
              sc_max_concurrent_posts: int = 100,
              sc_min_posts_interval_ms: int = 30,
              x_padding_bytes: str = "100-1000",
              mode: str = "auto",
              noGRPCHeader: bool = False,
              heartbeatPeriod: int = 0,
              keepAlivePeriod: int = 0,
              xmux: dict = {},
              encryption: str = "none",
              pqv: str = "",
              xhttp_extra: Optional[dict] = None,
              ech: str = "",
              pcs: str = "",
              ):

        payload = {
            "security": tls,
            "type": "tcp" if net == "raw" else net,
            "headerType": type
        }
        if flow:
            payload['flow'] = flow
        payload["encryption"] = encryption or "none"
        if pqv:
            payload["pqv"] = pqv

        if net == 'grpc':
            payload['serviceName'] = path
            payload["authority"] = host
            if multiMode:
                payload["mode"] = "multi"
            else:
                payload["mode"] = "gun"

        elif net == 'quic':
            payload['key'] = path
            payload["quicSecurity"] = host

        elif net in ("splithttp", "xhttp"):
            payload["type"] = "xhttp"
            payload["path"] = path
            payload["host"] = host
            payload["mode"] = mode or "auto"
            if xhttp_extra is not None:
                payload["extra"] = json.dumps(xhttp_extra, ensure_ascii=False, separators=(",", ":"))
        elif net == "raw":
            payload["type"] = "tcp"

        elif net == 'kcp':
            payload['seed'] = path
            payload["host"] = host

        elif net == "ws":
            payload["path"] = path
            payload["host"] = host
            if heartbeatPeriod:
                payload["heartbeatPeriod"] = heartbeatPeriod

        else:
            payload["path"] = path
            payload["host"] = host

        if tls == "tls":
            payload["sni"] = sni
            payload["fp"] = fp
            if alpn:
                payload["alpn"] = alpn
            if fs:
                payload["fragment"] = fs
            if ais:
                payload["allowInsecure"] = 1
            if ech:
                payload["ech"] = ech
            if pcs:
                payload["pcs"] = pcs

        elif tls == "reality":
            payload["sni"] = sni
            payload["fp"] = fp
            payload["pbk"] = pbk
            payload["sid"] = sid
            if spx:
                payload["spx"] = spx

        return (
            "vless://"
            + f"{id}@{address}:{port}?"
            + urlparse.urlencode(payload)
            + f"#{(urlparse.quote(remark))}"
        )

    @classmethod
    def trojan(cls,
               remark: str,
               address: str,
               port: int,
               password: str,
               net='tcp',
               path='',
               host='',
               type='',
               flow='',
               tls='none',
               sni='',
               fp='',
               alpn='',
               pbk='',
               sid='',
               spx='',
               ais='',
               fs="",
               multiMode: bool = False,
               sc_max_each_post_bytes: int = 1000000,
               sc_max_concurrent_posts: int = 100,
               sc_min_posts_interval_ms: int = 30,
               x_padding_bytes: str = "100-1000",
               mode: str = "auto",
               noGRPCHeader: bool = False,
               heartbeatPeriod: int = 0,
               keepAlivePeriod: int = 0,
               xmux: dict = {},
               xhttp_extra: Optional[dict] = None,
               ech: str = "",
               pcs: str = "",
               ):

        payload = {
            "security": tls,
            "type": net,
            "headerType": type
        }
        if flow and (tls in ('tls', 'reality') and net in ('tcp', 'raw', 'kcp') and type != 'http'):
            payload['flow'] = flow

        if net == 'grpc':
            payload['serviceName'] = path
            payload["authority"] = host
            if multiMode:
                payload["mode"] = "multi"
            else:
                payload["mode"] = "gun"

        elif net in ("splithttp", "xhttp"):
            payload["type"] = "xhttp"
            payload["path"] = path
            payload["host"] = host
            payload["mode"] = mode or "auto"
            if xhttp_extra is not None:
                payload["extra"] = json.dumps(xhttp_extra, ensure_ascii=False, separators=(",", ":"))

        elif net == 'quic':
            payload['key'] = path
            payload["quicSecurity"] = host

        elif net == 'kcp':
            payload['seed'] = path
            payload["host"] = host

        elif net == "ws":
            payload["path"] = path
            payload["host"] = host
            if heartbeatPeriod:
                payload["heartbeatPeriod"] = heartbeatPeriod

        else:
            payload["path"] = path
            payload["host"] = host

        if tls == "tls":
            payload["sni"] = sni
            payload["fp"] = fp
            if alpn:
                payload["alpn"] = alpn
            if fs:
                payload["fragment"] = fs
            if ais:
                payload["allowInsecure"] = 1
            if ech:
                payload["ech"] = ech
            if pcs:
                payload["pcs"] = pcs
        elif tls == "reality":
            payload["sni"] = sni
            payload["fp"] = fp
            payload["pbk"] = pbk
            payload["sid"] = sid
            if spx:
                payload["spx"] = spx

        return (
            "trojan://"
            + f"{urlparse.quote(password, safe=':')}@{address}:{port}?"
            + urlparse.urlencode(payload)
            + f"#{urlparse.quote(remark)}"
        )

    @classmethod
    def shadowsocks(
            cls, remark: str, address: str, port: int, password: str, method: str
    ):
        return (
            "ss://"
            + base64.b64encode(f"{method}:{password}".encode()).decode()
            + f"@{address}:{port}#{urlparse.quote(remark)}"
        )


class V2rayJsonConfig(str):

    def __init__(self):
        self.config = []
        self.template = render_template(V2RAY_SUBSCRIPTION_TEMPLATE)
        self.mux_template = render_template(MUX_TEMPLATE)
        user_agent_data = json.loads(render_template(USER_AGENT_TEMPLATE))

        if 'list' in user_agent_data and isinstance(user_agent_data['list'], list):
            self.user_agent_list = user_agent_data['list']
        else:
            self.user_agent_list = []

        grpc_user_agent_data = json.loads(render_template(GRPC_USER_AGENT_TEMPLATE))

        if 'list' in grpc_user_agent_data and isinstance(grpc_user_agent_data['list'], list):
            self.grpc_user_agent_data = grpc_user_agent_data['list']
        else:
            self.grpc_user_agent_data = []

        try:
            self.settings = json.loads(render_template(V2RAY_SETTINGS_TEMPLATE))
        except TemplateNotFound:
            self.settings = {}

        del user_agent_data, grpc_user_agent_data

    def add_config(self, remarks, outbounds):
        json_template = json.loads(self.template)
        json_template["remarks"] = remarks
        json_template["outbounds"] = outbounds + json_template["outbounds"]
        self.config.append(json_template)

    def render(self, reverse=False):
        if reverse:
            self.config.reverse()
        return json.dumps(self.config, indent=4, cls=UUIDEncoder)

    @staticmethod
    def tls_config(
        sni=None,
        fp=None,
        alpn=None,
        ais: bool = False,
        ech_config_list=None,
        pinned_peer_cert_sha256=None,
    ) -> dict:

        tlsSettings = {}
        if sni is not None:
            tlsSettings["serverName"] = sni

        tlsSettings['allowInsecure'] = ais if ais else False

        if fp:
            tlsSettings["fingerprint"] = fp
        if alpn:
            tlsSettings["alpn"] = [alpn] if not isinstance(
                alpn, list) else alpn
        if ech_config_list:
            tlsSettings["echConfigList"] = ech_config_list
        if pinned_peer_cert_sha256:
            tlsSettings["pinnedPeerCertSha256"] = pinned_peer_cert_sha256

        tlsSettings["show"] = False

        return tlsSettings

    @staticmethod
    def reality_config(sni=None, fp=None, pbk=None, sid=None, spx=None, mldsa65_verify=None) -> dict:

        realitySettings = {}
        if sni is not None:
            realitySettings["serverName"] = sni
        if fp:
            realitySettings["fingerprint"] = fp

        realitySettings["show"] = False

        if pbk:
            realitySettings["password"] = pbk
        if sid:
            realitySettings["shortId"] = sid
        if spx:
            realitySettings["spiderX"] = spx
        if mldsa65_verify:
            realitySettings["mldsa65Verify"] = mldsa65_verify

        return realitySettings

    def ws_config(self, path: str = "", host: str = "", random_user_agent: bool = False, heartbeatPeriod: int = 0) -> dict:
        wsSettings = copy.deepcopy(self.settings.get("wsSettings", {}))

        if "headers" not in wsSettings:
            wsSettings["headers"] = {}
        if path:
            wsSettings["path"] = path
        if host:
            wsSettings["host"] = host
        if random_user_agent:
            wsSettings["headers"]["User-Agent"] = choice(self.user_agent_list)
        if heartbeatPeriod:
            wsSettings["heartbeatPeriod"] = heartbeatPeriod

        return wsSettings

    def httpupgrade_config(self, path: str = "", host: str = "", random_user_agent: bool = False) -> dict:
        httpupgradeSettings = copy.deepcopy(self.settings.get("httpupgradeSettings", {}))

        if "headers" not in httpupgradeSettings:
            httpupgradeSettings["headers"] = {}
        if path:
            httpupgradeSettings["path"] = path
        if host:
            httpupgradeSettings["host"] = host
        if random_user_agent:
            httpupgradeSettings["headers"]["User-Agent"] = choice(
                self.user_agent_list)

        return httpupgradeSettings

    def xhttp_config(self, path="", host="", random_user_agent=False, mode="auto", extra=None, extra_override=False) -> dict:
        if extra_override:
            merged = copy.deepcopy(extra) if isinstance(extra, dict) else {}
        else:
            template = self.settings.get("xhttpSettings")
            if not isinstance(template, dict):
                template = self.settings.get("splithttpSettings", {})
            template = copy.deepcopy(template) if isinstance(template, dict) else {}
            if isinstance(template.get("extra"), dict):
                base = copy.deepcopy(template["extra"])
            else:
                base = {
                    key: copy.deepcopy(value)
                    for key, value in template.items()
                    if key not in ("host", "path", "mode", "extra")
                }
            try:
                base = validate_xhttp_extra(base) or {}
            except ValueError:
                base = {}
            if isinstance(extra, dict):
                base.update(copy.deepcopy(extra))
            merged = base
        try:
            merged = validate_xhttp_extra(merged) or {}
        except ValueError:
            merged = {}
        if random_user_agent:
            headers = merged.setdefault("headers", {})
            if not isinstance(headers, dict):
                headers = {}
                merged["headers"] = headers
            headers.setdefault("User-Agent", choice(self.user_agent_list))
        return {
            "path": path or "",
            "host": host or "",
            "mode": mode or "auto",
            "extra": merged,
        }

    def grpc_config(self, path: str = "", host: str = "", multiMode: bool = False,
                    random_user_agent: bool = False) -> dict:
        config = copy.deepcopy(self.settings.get("grpcSettings", {
            "idle_timeout": 60,
            "health_check_timeout": 20,
            "permit_without_stream": False,
            "initial_windows_size": 35538
        }))

        config["multiMode"] = multiMode

        if path:
            config["serviceName"] = path
        if host:
            config["authority"] = host

        if random_user_agent:
            config["user_agent"] = choice(self.grpc_user_agent_data)

        return config

    def tcp_config(self, headers="none", path: str = "", host: str = "", random_user_agent: bool = False) -> dict:
        if headers == "http":
            config = copy.deepcopy(self.settings.get("tcphttpSettings", {
                "header": {
                    "request": {
                        "headers": {
                            "Accept-Encoding": [
                                "gzip", "deflate"
                            ],
                            "Connection": [
                                "keep-alive"
                            ],
                            "Pragma": "no-cache"
                        },
                        "method": "GET",
                        "version": "1.1"
                    }
                }
            }))
        else:
            config = copy.deepcopy(self.settings.get("tcpSettings", self.settings.get("rawSettings", {
                "header": {
                    "type": "none"
                }
            })))
        if "header" not in config:
            config["header"] = {}

        if headers:
            config["header"]["type"] = headers

        if any((path, host, random_user_agent)):
            if "request" not in config["header"]:
                config["header"]["request"] = {}

        if any((random_user_agent, host)):
            if "headers" not in config["header"]["request"]:
                config["header"]["request"]["headers"] = {}

        if path:
            config["header"]["request"]["path"] = [path]

        if host:
            config["header"]["request"]["headers"]["Host"] = [host]

        if random_user_agent:
            config["header"]["request"]["headers"]["User-Agent"] = [
                choice(self.user_agent_list)]

        return config

    def http_config(self, net="http", path: str = "", host: str = "", random_user_agent: bool = False) -> dict:
        if net == "h2":
            config = copy.deepcopy(self.settings.get("h2Settings", {
                "header": {}
            }))
        elif net == "h3":
            config = copy.deepcopy(self.settings.get("h3Settings", {
                "header": {}
            }))
        else:
            config = self.settings.get("httpSettings", {
                "header": {}
            })
        if "header" not in config:
            config["header"] = {}

        config["path"] = path
        if host:
            config["host"] = [host]
        else:
            config["host"] = []
        if random_user_agent:
            config["headers"]["User-Agent"] = [
                choice(self.user_agent_list)]

        return config

    def quic_config(self, path=None, host=None, header=None) -> dict:
        quicSettings = copy.deepcopy(self.settings.get("quicSettings", {
            "security": "none",
            "header": {
                "type": "none"
            },
            "key": ""
        }))
        if "header" not in quicSettings:
            quicSettings["header"] = {"type": "none"}

        if path:
            quicSettings["key"] = path
        if host:
            quicSettings["security"] = host
        if header:
            quicSettings["header"]["type"] = header

        return quicSettings

    def kcp_config(self, seed=None, host=None, header=None) -> dict:
        kcpSettings = copy.deepcopy(self.settings.get("kcpSettings", {
            "header": {
                "type": "none"
            },
            "mtu": 1350,
            "tti": 50,
            "uplinkCapacity": 12,
            "downlinkCapacity": 100,
            "congestion": False,
            "readBufferSize": 2,
            "writeBufferSize": 2,
        }))
        if "header" not in kcpSettings:
            kcpSettings["header"] = {"type": "none"}

        if seed:
            kcpSettings["seed"] = seed
        if header:
            kcpSettings["header"]["type"] = header
        if host:
            kcpSettings["header"]["domain"] = host

        return kcpSettings

    @staticmethod
    def stream_setting_config(network=None, security=None,
                              network_setting=None, tls_settings=None,
                              sockopt=None, finalmask=None) -> dict:

        streamSettings = {"network": network}

        if security and security != "none":
            streamSettings["security"] = security
            streamSettings[f"{security}Settings"] = tls_settings

        if network and network_setting:
            streamSettings[f"{network}Settings"] = network_setting

        if sockopt:
            streamSettings['sockopt'] = sockopt

        if isinstance(finalmask, dict) and finalmask:
            streamSettings["finalmask"] = copy.deepcopy(finalmask)

        return streamSettings

    @staticmethod
    def vmess_config(address=None, port=None, id=None) -> dict:
        return {
            "vnext": [
                {
                    "address": address,
                    "port": port,
                    "users": [
                        {
                            "id": id,
                            "alterId": 0,
                            "email": "https://gozargah.github.io/marzban/",
                            "security": "auto"
                        }
                    ],
                }
            ]
        }

    @staticmethod
    def vless_config(address=None, port=None, id=None, flow="", encryption="none") -> dict:
        return {
            "vnext": [
                {
                    "address": address,
                    "port": port,
                    "users": [
                        {
                            "id": id,
                            "security": "auto",
                            "encryption": encryption or "none",
                            "email": "https://gozargah.github.io/marzban/",
                            "alterId": 0,
                            "flow": flow
                        }
                    ],
                }
            ]
        }

    @staticmethod
    def trojan_config(address=None, port=None, password=None) -> dict:
        return {
            "servers": [
                {
                    "address": address,
                    "port": port,
                    "password": password,
                    "email": "https://gozargah.github.io/marzban/",
                }
            ]
        }

    @staticmethod
    def shadowsocks_config(address=None, port=None, password=None, method=None) -> dict:
        return {
            "servers": [
                {
                    "address": address,
                    "port": port,
                    "password": password,
                    "email": "https://gozargah.github.io/marzban/",
                    "method": method,
                    "uot": False,
                }
            ]
        }

    @staticmethod
    def make_fragment(fragment: str) -> dict:
        length, interval, packets = fragment.split(',')
        return {
            "packets": packets,
            "length": length,
            "interval": interval
        }

    @staticmethod
    def make_noises(noises: str) -> list:
        sn = noises.split("&")
        noises_settings = []
        for n in sn:
            try:
                tp, delay = n.split(',')
                _type, packet = tp.split(":")
                noises_settings.append({
                    "type": _type,
                    "packet": packet,
                    "delay": delay
                })
            except ValueError:
                pass

        return noises_settings

    @staticmethod
    def make_dialer_outbound(fragment: str = "", noises: str = "") -> Union[dict, None]:
        dialer_settings = {}
        if fragment:
            dialer_settings["fragment"] = V2rayJsonConfig.make_fragment(fragment)
        if noises:
            dialer_settings["noises"] = V2rayJsonConfig.make_noises(noises)

        if dialer_settings:
            return {
                "tag": "dialer",
                "protocol": "freedom",
                "settings": dialer_settings
            }

        return None

    def make_stream_setting(self,
                            net='',
                            path='',
                            host='',
                            tls='',
                            sni='',
                            fp='',
                            alpn='',
                            pbk='',
                            sid='',
                            spx='',
                            headers='',
                            ais='',
                            dialer_proxy='',
                            multiMode: bool = False,
                            random_user_agent: bool = False,
                            mode: str = "auto",
                            heartbeatPeriod: int = 0,
                            extra=None,
                            extra_override: bool = False,
                            mldsa65_verify=None,
                            finalmask=None,
                            ech_config_list=None,
                            pinned_peer_cert_sha256=None,
                            ) -> dict:

        if net == "ws":
            network_setting = self.ws_config(
                path=path, host=host, random_user_agent=random_user_agent, heartbeatPeriod=heartbeatPeriod)
        elif net == "grpc":
            network_setting = self.grpc_config(
                path=path, host=host, multiMode=multiMode, random_user_agent=random_user_agent)
        elif net in ("h3", "h2", "http"):
            network_setting = self.http_config(
                net=net, path=path, host=host, random_user_agent=random_user_agent)
        elif net == "kcp":
            network_setting = self.kcp_config(
                seed=path, host=host, header=headers)
        elif net in ("tcp", "raw") and tls != "reality":
            network_setting = self.tcp_config(
                headers=headers, path=path, host=host, random_user_agent=random_user_agent)
        elif net == "quic":
            network_setting = self.quic_config(
                path=path, host=host, header=headers)
        elif net == "httpupgrade":
            network_setting = self.httpupgrade_config(
                path=path, host=host, random_user_agent=random_user_agent)
        elif net in ("splithttp", "xhttp"):
            net = "xhttp"
            network_setting = self.xhttp_config(
                path=path,
                host=host if isinstance(host, str) else "",
                random_user_agent=random_user_agent,
                mode=mode,
                extra=extra,
                extra_override=extra_override,
            )
        else:
            network_setting = {}

        if tls == "tls":
            tls_settings = self.tls_config(
                sni=sni,
                fp=fp,
                alpn=alpn,
                ais=ais,
                ech_config_list=ech_config_list,
                pinned_peer_cert_sha256=pinned_peer_cert_sha256,
            )
        elif tls == "reality":
            tls_settings = self.reality_config(
                sni=sni, fp=fp, pbk=pbk, sid=sid, spx=spx, mldsa65_verify=mldsa65_verify)
        else:
            tls_settings = None

        if dialer_proxy:
            sockopt = {
                "dialerProxy": dialer_proxy
            }
        else:
            sockopt = None

        return self.stream_setting_config(network=net, security=tls,
                                          network_setting=network_setting,
                                          tls_settings=tls_settings,
                                          sockopt=sockopt,
                                          finalmask=finalmask)

    def add(self, remark: str, address: str, inbound: dict, settings: dict):

        net = inbound['network']
        protocol = inbound['protocol']
        port = inbound['port']
        if isinstance(port, str):
            ports = port.split(',')
            port = int(choice(ports))

        tls = (inbound['tls'])
        headers = inbound['header_type']
        fragment = inbound['fragment_setting']
        noise = inbound['noise_setting']
        path = inbound["path"]
        multi_mode = inbound.get("multiMode", False)

        if net in ["grpc", "gun"]:
            if multi_mode:
                path = get_grpc_multi(path)
            else:
                path = get_grpc_gun(path)

        outbound = {
            "tag": "proxy",
            "protocol": protocol
        }

        if inbound['protocol'] == 'vmess':
            outbound["settings"] = self.vmess_config(address=address,
                                                     port=port,
                                                     id=settings['id'])

        elif inbound['protocol'] == 'vless':
            flow = settings.get('flow', '') if supports_vless_flow(inbound) else None

            outbound["settings"] = self.vless_config(address=address,
                                                     port=port,
                                                     id=settings['id'],
                                                     flow=flow,
                                                     encryption=inbound.get("vless_encryption") or "none")

        elif inbound['protocol'] == 'trojan':
            outbound["settings"] = self.trojan_config(address=address,
                                                      port=port,
                                                      password=settings['password'])

        elif inbound['protocol'] == 'shadowsocks':
            ss_method, ss_password = resolve_shadowsocks_settings(inbound, settings)
            outbound["settings"] = self.shadowsocks_config(address=address,
                                                           port=port,
                                                           password=ss_password,
                                                           method=ss_method)

        elif inbound['protocol'] == 'hysteria':
            if tls != 'tls':
                return
            alpn = inbound.get('alpn', None)
            hysteria_settings = {"version": 2, "auth": settings["auth"]}
            if inbound.get("udp_idle_timeout"):
                hysteria_settings["udpIdleTimeout"] = inbound["udp_idle_timeout"]
            stream_settings = {
                "method": "hysteria",
                "security": "tls",
                "tlsSettings": self.tls_config(
                    sni=inbound.get("sni") or None,
                    fp=inbound.get("fp") or None,
                    alpn=alpn.rsplit(sep=",") if isinstance(alpn, str) and alpn else alpn,
                    ais=inbound.get("ais") or False,
                    ech_config_list=inbound.get("ech_config_list") or None,
                    pinned_peer_cert_sha256=inbound.get("pinned_peer_cert_sha256") or None,
                ),
                "hysteriaSettings": hysteria_settings,
            }
            finalmask = inbound.get("finalmask")
            if isinstance(finalmask, dict) and finalmask:
                stream_settings["finalmask"] = copy.deepcopy(finalmask)
            outbound = {
                "tag": "proxy",
                "protocol": "hysteria",
                "settings": {"version": 2, "address": address, "port": int(port)},
                "streamSettings": stream_settings,
            }
            self.add_config(remarks=remark, outbounds=[outbound])
            return

        outbounds = [outbound]
        dialer_proxy = ''
        extra_outbound = self.make_dialer_outbound(fragment, noise)
        if extra_outbound:
            dialer_proxy = extra_outbound['tag']
            outbounds.append(extra_outbound)

        alpn = inbound.get('alpn', None)
        outbound["streamSettings"] = self.make_stream_setting(
            net=net,
            tls=tls,
            sni=inbound['sni'],
            host=inbound['host'],
            path=path,
            alpn=alpn.rsplit(sep=",") if alpn else None,
            fp=inbound.get('fp', ''),
            pbk=inbound.get('pbk', ''),
            sid=inbound.get('sid', ''),
            spx=inbound.get('spx', ''),
            headers=headers,
            ais=inbound.get('ais', ''),
            dialer_proxy=dialer_proxy,
            multiMode=multi_mode,
            random_user_agent=inbound.get('random_user_agent', False),
            mode=inbound.get("mode", "auto"),
            heartbeatPeriod=inbound.get("heartbeatPeriod", 0),
            extra=inbound.get("xhttp_extra"),
            extra_override=bool(inbound.get("xhttp_extra_override")),
            mldsa65_verify=inbound.get("mldsa65Verify"),
            finalmask=inbound.get("finalmask"),
            ech_config_list=inbound.get("ech_config_list"),
            pinned_peer_cert_sha256=inbound.get("pinned_peer_cert_sha256"),
        )

        mux_json = json.loads(self.mux_template)
        mux_config = mux_json["v2ray"]

        if inbound.get('mux_enable', False):
            outbound["mux"] = mux_config
            outbound["mux"]["enabled"] = True

        self.add_config(remarks=remark, outbounds=outbounds)
