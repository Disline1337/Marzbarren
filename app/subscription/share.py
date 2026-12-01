import base64
import copy
import json
import random
import secrets
from collections import defaultdict
from datetime import datetime as dt
from datetime import timedelta
from typing import TYPE_CHECKING, List, Literal, Union
from urllib.parse import quote

import yaml
from jdatetime import date as jd

from app import xray
from app.templates import render_template
from app.utils.system import get_public_ip, get_public_ipv6, readable_size

from . import *

if TYPE_CHECKING:
    from app.models.user import UserResponse

from config import (
    ACTIVE_STATUS_TEXT,
    DISABLED_STATUS_TEXT,
    EXPIRED_STATUS_TEXT,
    LIMITED_STATUS_TEXT,
    ONHOLD_STATUS_TEXT,
    SINGBOX_SUBSCRIPTION_TEMPLATE,
    V2RAY_SUBSCRIPTION_TEMPLATE,
)

SERVER_IP = get_public_ip()
SERVER_IPV6 = get_public_ipv6()

STATUS_EMOJIS = {
    "active": "✅",
    "expired": "⌛️",
    "limited": "🪫",
    "disabled": "❌",
    "on_hold": "🔌",
}

STATUS_TEXTS = {
    "active": ACTIVE_STATUS_TEXT,
    "expired": EXPIRED_STATUS_TEXT,
    "limited": LIMITED_STATUS_TEXT,
    "disabled": DISABLED_STATUS_TEXT,
    "on_hold": ONHOLD_STATUS_TEXT,
}


def generate_v2ray_links(proxies: dict, inbounds: dict, extra_data: dict, reverse: bool) -> list:
    format_variables = setup_format_variables(extra_data)
    conf = V2rayShareLink()
    return process_inbounds_and_tags(inbounds, proxies, format_variables, conf=conf, reverse=reverse)


def generate_clash_subscription(
        proxies: dict, inbounds: dict, extra_data: dict, reverse: bool, is_meta: bool = False
) -> str:
    if is_meta is True:
        conf = ClashMetaConfiguration()
    else:
        conf = ClashConfiguration()

    format_variables = setup_format_variables(extra_data)
    return process_inbounds_and_tags(
        inbounds, proxies, format_variables, conf=conf, reverse=reverse
    )


def generate_singbox_subscription(
        proxies: dict, inbounds: dict, extra_data: dict, reverse: bool
) -> str:
    conf = SingBoxConfiguration()

    format_variables = setup_format_variables(extra_data)
    return process_inbounds_and_tags(
        inbounds, proxies, format_variables, conf=conf, reverse=reverse
    )


def generate_outline_subscription(
        proxies: dict, inbounds: dict, extra_data: dict, reverse: bool,
) -> str:
    conf = OutlineConfiguration()

    format_variables = setup_format_variables(extra_data)
    return process_inbounds_and_tags(
        inbounds, proxies, format_variables, conf=conf, reverse=reverse
    )


def generate_v2ray_json_subscription(
        proxies: dict, inbounds: dict, extra_data: dict, reverse: bool,
) -> str:
    conf = V2rayJsonConfig()

    format_variables = setup_format_variables(extra_data)
    return process_inbounds_and_tags(
        inbounds, proxies, format_variables, conf=conf, reverse=reverse
    )


def generate_subscription(
        user: "UserResponse",
        config_format: Literal["v2ray", "clash-meta", "clash", "sing-box", "outline", "v2ray-json"],
        as_base64: bool,
        reverse: bool,
) -> str:
    kwargs = {
        "proxies": user.proxies,
        "inbounds": user.inbounds,
        "extra_data": user.__dict__,
        "reverse": reverse,
    }

    if config_format == "v2ray":
        config = "\n".join(generate_v2ray_links(**kwargs))
    elif config_format == "clash-meta":
        config = generate_clash_subscription(**kwargs, is_meta=True)
    elif config_format == "clash":
        config = generate_clash_subscription(**kwargs)
    elif config_format == "sing-box":
        config = generate_singbox_subscription(**kwargs)
    elif config_format == "outline":
        config = generate_outline_subscription(**kwargs)
    elif config_format == "v2ray-json":
        config = generate_v2ray_json_subscription(**kwargs)
    else:
        raise ValueError(f'Unsupported format "{config_format}"')

    if as_base64:
        config = base64.b64encode(config.encode()).decode()

    return config


def generate_inactive_stub_subscription(
        message: str,
        config_format: Literal["v2ray", "clash-meta", "clash", "sing-box", "outline", "v2ray-json"],
        as_base64: bool,
) -> str:
    """Return a direct-only stub subscription displaying a notice for inactive accounts."""
    remark = (message or "Subscription expired").strip()

    if config_format == "v2ray-json":
        cfg = json.loads(render_template(V2RAY_SUBSCRIPTION_TEMPLATE))
        cfg["remarks"] = remark
        cfg["outbounds"] = [{"tag": "direct", "protocol": "freedom", "settings": {}}]
        cfg["routing"] = {
            "domainStrategy": "AsIs",
            "rules": [
                {
                    "type": "field",
                    "port": "0-65535",
                    "outboundTag": "direct",
                }
            ],
        }
        config = json.dumps([cfg], indent=4, ensure_ascii=False)
    elif config_format in ("clash-meta", "clash"):
        data = {
            "mode": "rule",
            "proxies": [],
            "proxy-groups": [
                {
                    "name": remark,
                    "type": "select",
                    "proxies": ["DIRECT"],
                }
            ],
            "rules": ["MATCH,DIRECT"],
        }
        config = yaml.safe_dump(data, allow_unicode=True, sort_keys=False)
    elif config_format == "sing-box":
        cfg = json.loads(render_template(SINGBOX_SUBSCRIPTION_TEMPLATE))
        cfg["outbounds"] = [{"type": "direct", "tag": remark}]
        cfg["route"] = {"final": remark}
        config = json.dumps(cfg, indent=4, ensure_ascii=False)
    elif config_format == "outline":
        config = json.dumps({"error": {"message": remark}}, ensure_ascii=False)
    elif config_format == "v2ray":
        config = (
            "vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443"
            f"?encryption=none&security=none&type=tcp#{quote(remark)}"
        )
    else:
        raise ValueError(f'Unsupported format "{config_format}"')

    if as_base64:
        config = base64.b64encode(config.encode("utf-8")).decode("ascii")

    return config


def format_time_left(seconds_left: int) -> str:
    if not seconds_left or seconds_left <= 0:
        return "∞"

    minutes, seconds = divmod(seconds_left, 60)
    hours, minutes = divmod(minutes, 60)
    days, hours = divmod(hours, 24)
    months, days = divmod(days, 30)

    result = []
    if months:
        result.append(f"{months}m")
    if days:
        result.append(f"{days}d")
    if hours and (days < 7):
        result.append(f"{hours}h")
    if minutes and not (months or days):
        result.append(f"{minutes}m")
    if seconds and not (months or days):
        result.append(f"{seconds}s")
    return " ".join(result)


def setup_format_variables(extra_data: dict) -> dict:
    from app.models.user import UserStatus

    user_status = extra_data.get("status")
    expire_timestamp = extra_data.get("expire")
    on_hold_expire_duration = extra_data.get("on_hold_expire_duration")
    now = dt.utcnow()
    now_ts = now.timestamp()

    if user_status != UserStatus.on_hold:
        if expire_timestamp is not None and expire_timestamp >= 0:
            seconds_left = expire_timestamp - int(dt.utcnow().timestamp())
            expire_datetime = dt.fromtimestamp(expire_timestamp)
            expire_date = expire_datetime.date()
            jalali_expire_date = jd.fromgregorian(
                year=expire_date.year, month=expire_date.month, day=expire_date.day
            ).strftime("%Y-%m-%d")
            if now_ts < expire_timestamp:
                days_left = (expire_datetime - dt.utcnow()).days + 1
                time_left = format_time_left(seconds_left)
            else:
                days_left = "0"
                time_left = "0"

        else:
            days_left = "∞"
            time_left = "∞"
            expire_date = "∞"
            jalali_expire_date = "∞"
    else:
        if on_hold_expire_duration is not None and on_hold_expire_duration >= 0:
            days_left = timedelta(seconds=on_hold_expire_duration).days
            time_left = format_time_left(on_hold_expire_duration)
            expire_date = "-"
            jalali_expire_date = "-"
        else:
            days_left = "∞"
            time_left = "∞"
            expire_date = "∞"
            jalali_expire_date = "∞"

    if extra_data.get("data_limit"):
        data_limit = readable_size(extra_data["data_limit"])
        data_left = extra_data["data_limit"] - extra_data["used_traffic"]
        if data_left < 0:
            data_left = 0
        data_left = readable_size(data_left)
    else:
        data_limit = "∞"
        data_left = "∞"

    status_emoji = STATUS_EMOJIS.get(extra_data.get("status")) or ""
    status_text = STATUS_TEXTS.get(extra_data.get("status")) or ""

    format_variables = defaultdict(
        lambda: "<missing>",
        {
            "SERVER_IP": SERVER_IP,
            "SERVER_IPV6": SERVER_IPV6,
            "USERNAME": extra_data.get("username", "{USERNAME}"),
            "DATA_USAGE": readable_size(extra_data.get("used_traffic")),
            "DATA_LIMIT": data_limit,
            "DATA_LEFT": data_left,
            "DAYS_LEFT": days_left,
            "EXPIRE_DATE": expire_date,
            "JALALI_EXPIRE_DATE": jalali_expire_date,
            "TIME_LEFT": time_left,
            "STATUS_EMOJI": status_emoji,
            "STATUS_TEXT": status_text,
        },
    )

    return format_variables

def _project_host(inbound: dict, host: dict, format_variables: dict):
    """Return one subscription projection. None skips an incompatible host."""
    encryption = host.get("vless_encryption")
    required = bool(inbound.get("vless_encryption_required"))
    if required and encryption in (None, "none"):
        return None
    if not required and encryption not in (None, "none"):
        return None

    projected = inbound.copy()
    sids = [sid for sid in (inbound.get("sids") or []) if sid]
    if not sids:
        sids = [sid for sid in (inbound.get("sids") or []) if sid == ""]
    if sids:
        projected["sid"] = random.choice(sids)

    sni = ""
    sni_list = host["sni"] or inbound["sni"]
    if sni_list:
        salt = secrets.token_hex(8)
        sni = random.choice(sni_list).replace("*", salt).format_map(format_variables)

    req_host = ""
    req_host_list = host["host"] or inbound["host"]
    if req_host_list:
        salt = secrets.token_hex(8)
        req_host = random.choice(req_host_list).replace("*", salt).format_map(format_variables)

    address = ""
    if host["address"]:
        salt = secrets.token_hex(8)
        address = random.choice(host["address"]).replace("*", salt).format_map(format_variables)

    if host["path"] is not None:
        path = host["path"].format_map(format_variables)
    else:
        path = inbound.get("path", "").format_map(format_variables)

    if host.get("use_sni_as_host", False) and sni:
        req_host = sni

    projected.update({
        "address": address,
        "port": host["port"] or inbound["port"],
        "sni": sni,
        "host": req_host,
        "tls": inbound["tls"] if host["tls"] is None else host["tls"],
        "alpn": host["alpn"] if host["alpn"] else inbound.get("alpn") or None,
        "path": path,
        "fp": host["fingerprint"] or inbound.get("fp", ""),
        "ais": host["allowinsecure"] or inbound.get("allowinsecure", ""),
        "mux_enable": host["mux_enable"],
        "fragment_setting": host["fragment_setting"],
        "noise_setting": host["noise_setting"],
        "random_user_agent": host["random_user_agent"],
        "ech_config_list": host.get("ech_config_list") or inbound.get("ech_config_list") or None,
        "pinned_peer_cert_sha256": host.get("pinned_peer_cert_sha256") or inbound.get("pinned_peer_cert_sha256") or None,
    })
    if inbound.get("protocol") == "vless":
        projected["vless_encryption"] = encryption if encryption is not None else "none"
    if inbound.get("network") in ("xhttp", "splithttp"):
        if host.get("xhttp_mode") is not None:
            projected["mode"] = host["xhttp_mode"]
        override = host.get("xhttp_extra") is not None
        projected["xhttp_extra_override"] = override
        if override:
            projected["xhttp_extra"] = copy.deepcopy(host["xhttp_extra"])
        elif isinstance(projected.get("xhttp_extra"), dict):
            projected["xhttp_extra"] = copy.deepcopy(projected["xhttp_extra"])
    override = host.get("finalmask") is not None
    projected["finalmask_override"] = override
    if override:
        projected["finalmask"] = copy.deepcopy(host["finalmask"])
    elif isinstance(projected.get("finalmask"), dict):
        projected["finalmask"] = copy.deepcopy(projected["finalmask"])
    return projected



def process_inbounds_and_tags(
        inbounds: dict,
        proxies: dict,
        format_variables: dict,
        conf: Union[
            V2rayShareLink,
            V2rayJsonConfig,
            SingBoxConfiguration,
            ClashConfiguration,
            ClashMetaConfiguration,
            OutlineConfiguration
        ],
        reverse=False,
) -> Union[List, str]:
    _inbounds = []
    for protocol, tags in inbounds.items():
        for tag in tags:
            _inbounds.append((protocol, [tag]))
    index_dict = {proxy: index for index, proxy in enumerate(
        xray.config.inbounds_by_tag.keys())}
    inbounds = sorted(
        _inbounds, key=lambda x: index_dict.get(x[1][0], float('inf')))

    for protocol, tags in inbounds:
        settings = proxies.get(protocol)
        if not settings:
            continue

        format_variables.update({"PROTOCOL": protocol.name})
        for tag in tags:
            inbound = xray.config.inbounds_by_tag.get(tag)
            if not inbound:
                continue

            format_variables.update({"TRANSPORT": inbound["network"]})
            for host in xray.hosts.get(tag, []):
                projected = _project_host(inbound, host, format_variables)
                if projected is None:
                    continue
                conf.add(
                    remark=host["remark"].format_map(format_variables),
                    address=projected.pop("address"),
                    inbound=projected,
                    settings=settings.model_dump()
                )

    return conf.render(reverse=reverse)


def encode_title(text: str) -> str:
    return f"base64:{base64.b64encode(text.encode()).decode()}"
