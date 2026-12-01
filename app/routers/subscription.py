import base64
import re
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Request, Response
from fastapi.responses import HTMLResponse
from packaging.version import InvalidVersion, Version

from app import xray
from app.db import Session, crud, get_db
from app.dependencies import get_validated_sub, validate_dates
from app.models.panel_settings import PanelSettingsResponse
from app.models.user import SubscriptionUserResponse, UserResponse, UserStatus
from app.subscription.routing import apply_happ_json_routing, apply_mihomo_routing, build_routing_link
from app.subscription.share import encode_title, generate_inactive_stub_subscription, generate_subscription
from app.templates import render_template
from app.utils.hwid import (
    HwidCheckResult,
    extract_hwid_headers,
    hwid_response_headers,
)
from config import (
    HWID_ENABLED,
    HWID_MAX_DEVICES_ANNOUNCE,
    HWID_REQUIRE_DEVICE_FOR_XRAY,
    SUB_DISABLED_STUB_TEXT,
    SUB_EXPIRED_STUB_TEXT,
    SUB_HIDE_SETTINGS,
    SUB_INACTIVE_STUB_ENABLED,
    SUB_LIMITED_STUB_TEXT,
    SUB_PROFILE_TITLE,
    SUB_SUPPORT_URL,
    SUB_UPDATE_INTERVAL,
    SUBSCRIPTION_PAGE_TEMPLATE,
    USE_CUSTOM_JSON_DEFAULT,
    USE_CUSTOM_JSON_FOR_HAPP,
    USE_CUSTOM_JSON_FOR_STREISAND,
    USE_CUSTOM_JSON_FOR_V2RAYN,
    USE_CUSTOM_JSON_FOR_V2RAYNG,
    XRAY_SUBSCRIPTION_PATH,
)

client_config = {
    "clash-meta": {"config_format": "clash-meta", "media_type": "text/yaml", "as_base64": False, "reverse": False},
    "sing-box": {"config_format": "sing-box", "media_type": "application/json", "as_base64": False, "reverse": False},
    "clash": {"config_format": "clash", "media_type": "text/yaml", "as_base64": False, "reverse": False},
    "v2ray": {"config_format": "v2ray", "media_type": "text/plain", "as_base64": True, "reverse": False},
    "outline": {"config_format": "outline", "media_type": "application/json", "as_base64": False, "reverse": False},
    "v2ray-json": {"config_format": "v2ray-json", "media_type": "application/json", "as_base64": False,
                   "reverse": False}
}

_CLASH_META_AGENT = re.compile(
    r"^(?:clash-verge|clash[-\.]?meta|flclash|mihomo|koala-clash/|clash-party/)",
    re.IGNORECASE,
)

_HAPP_VERSION = re.compile(r"^Happ/(\d+(?:\.\d+)*)", re.IGNORECASE)
_INCY_AGENT = re.compile(r"^INCY/", re.IGNORECASE)
_HAPP_JSON_MIN = Version("1.63.1")

router = APIRouter(tags=['Subscription'], prefix=f'/{XRAY_SUBSCRIPTION_PATH}')


def get_subscription_user_info(user: UserResponse) -> dict:
    """Retrieve user subscription information including upload, download, total data, and expiry."""
    return {
        "upload": 0,
        "download": user.used_traffic,
        "total": user.data_limit if user.data_limit is not None else 0,
        "expire": user.expire if user.expire is not None else 0,
    }


def _client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return None


def _resolve_panel_settings(db: Session) -> PanelSettingsResponse:
    """Use saved DB settings when present, otherwise honor module-level config defaults."""
    stored = crud.get_stored_panel_settings(db)
    if stored is not None:
        return stored
    try:
        update_interval = max(1, min(720, int(str(SUB_UPDATE_INTERVAL).strip())))
    except (TypeError, ValueError):
        update_interval = 12
    return PanelSettingsResponse(
        hwid_enabled=bool(HWID_ENABLED),
        hwid_max_devices_announce=str(HWID_MAX_DEVICES_ANNOUNCE or ""),
        hwid_require_device_for_xray=bool(HWID_REQUIRE_DEVICE_FOR_XRAY),
        sub_profile_title=str(SUB_PROFILE_TITLE or "Subscription"),
        sub_support_url=str(SUB_SUPPORT_URL or ""),
        sub_update_interval=update_interval,
        sub_hide_settings=bool(SUB_HIDE_SETTINGS),
        sub_inactive_stub_enabled=bool(SUB_INACTIVE_STUB_ENABLED),
        sub_expired_stub_text=str(SUB_EXPIRED_STUB_TEXT or "⚠️ У вас закончилась подписка"),
        sub_limited_stub_text=str(SUB_LIMITED_STUB_TEXT or "⚠️ Закончился лимит трафика"),
        sub_disabled_stub_text=str(SUB_DISABLED_STUB_TEXT or "⛔ Подписка отключена"),
        use_custom_json_default=bool(USE_CUSTOM_JSON_DEFAULT),
        use_custom_json_for_happ=bool(USE_CUSTOM_JSON_FOR_HAPP),
        use_custom_json_for_v2rayng=bool(USE_CUSTOM_JSON_FOR_V2RAYNG),
        use_custom_json_for_v2rayn=bool(USE_CUSTOM_JSON_FOR_V2RAYN),
        use_custom_json_for_streisand=bool(USE_CUSTOM_JSON_FOR_STREISAND),
    )


def _base_subscription_headers(
    request: Request,
    user: UserResponse,
    panel: Optional[PanelSettingsResponse] = None,
) -> dict:
    support_url = panel.sub_support_url if panel is not None else SUB_SUPPORT_URL
    profile_title = panel.sub_profile_title if panel is not None else SUB_PROFILE_TITLE
    update_interval = str(panel.sub_update_interval) if panel is not None else SUB_UPDATE_INTERVAL
    hide_settings = panel.sub_hide_settings if panel is not None else SUB_HIDE_SETTINGS

    headers = {
        "content-disposition": f'attachment; filename="{user.username}"',
        "profile-web-page-url": str(request.url),
        "support-url": support_url,
        "profile-title": encode_title(profile_title),
        "profile-update-interval": update_interval,
        "subscription-userinfo": "; ".join(
            f"{key}={val}"
            for key, val in get_subscription_user_info(user).items()
        ),
    }
    if hide_settings:
        headers["hide-settings"] = "1"
    return headers


def prefers_html(request: Request) -> bool:
    """True only when the client prefers an HTML document, not when text/html is merely listed."""
    accept = request.headers.get("accept", "")
    media = accept.split(",", 1)[0].split(";", 1)[0].strip().lower()
    return media == "text/html"


def _valid_support_url(url: Optional[str]) -> str:
    cleaned = (url or "").strip()
    if cleaned.rstrip("/") in ("", "https://t.me", "http://t.me"):
        return ""
    return cleaned


def _inactive_stub_message(user: UserResponse, panel: PanelSettingsResponse) -> Optional[str]:
    if not panel.sub_inactive_stub_enabled:
        return None
    status = user.status
    if status == UserStatus.expired:
        return panel.sub_expired_stub_text or "⚠️ У вас закончилась подписка"
    if status == UserStatus.limited:
        return panel.sub_limited_stub_text or "⚠️ Закончился лимит трафика"
    if status == UserStatus.disabled:
        return panel.sub_disabled_stub_text or "⛔ Подписка отключена"
    return None


def _resolve_inactive_format(user_agent: str, panel: PanelSettingsResponse) -> tuple[str, str, bool]:
    if _CLASH_META_AGENT.match(user_agent):
        return "clash-meta", "text/yaml", False
    if re.match(r'^([Cc]lash|[Ss]tash)', user_agent):
        return "clash", "text/yaml", False
    if re.match(r'^(SFA|SFI|SFM|SFT|[Kk]aring|[Hh]iddify[Nn]ext)', user_agent):
        return "sing-box", "application/json", False
    if re.match(r'^(SS|SSR|SSD|SSS|Outline|Shadowsocks|SSconf)', user_agent):
        return "outline", "application/json", False
    if (panel.use_custom_json_default or panel.use_custom_json_for_v2rayn) and re.match(r'^v2rayN/(\d+\.\d+)', user_agent):
        version_str = re.match(r'^v2rayN/(\d+\.\d+)', user_agent).group(1)
        if Version(version_str) >= Version("6.40"):
            return "v2ray-json", "application/json", False
        return "v2ray", "text/plain", True
    if (panel.use_custom_json_default or panel.use_custom_json_for_v2rayng) and re.match(r'^v2rayNG/(\d+\.\d+\.\d+)', user_agent):
        version_str = re.match(r'^v2rayNG/(\d+\.\d+\.\d+)', user_agent).group(1)
        if Version(version_str) >= Version("1.8.18"):
            return "v2ray-json", "application/json", False
        return "v2ray", "text/plain", True
    if re.match(r'^[Ss]treisand', user_agent):
        if panel.use_custom_json_default or panel.use_custom_json_for_streisand:
            return "v2ray-json", "application/json", False
        return "v2ray", "text/plain", True
    if _HAPP_VERSION.match(user_agent) or _INCY_AGENT.match(user_agent):
        if _happ_prefers_json(user_agent):
            return "v2ray-json", "application/json", False
        return "v2ray", "text/plain", True
    if panel.use_custom_json_default:
        return "v2ray-json", "application/json", False
    return "v2ray", "text/plain", True


def _inactive_stub_response(
    message: str,
    config_format: str,
    media_type: str,
    as_base64: bool,
    response_headers: dict,
) -> Response:
    headers = dict(response_headers)
    if "announce" not in headers:
        headers["announce"] = encode_title(message)
    conf = generate_inactive_stub_subscription(
        message=message,
        config_format=config_format,
        as_base64=as_base64,
    )
    return Response(content=conf, media_type=media_type, headers=headers)


def subscription_page(
    request: Request,
    db: Session,
    dbuser,
    user: UserResponse,
    panel: Optional[PanelSettingsResponse] = None,
) -> HTMLResponse:
    """Browser info page. Proxy links stay hidden unless this request passes the device check."""
    panel = panel if panel is not None else _resolve_panel_settings(db)
    links_hidden = False
    if _inactive_stub_message(user, panel) is not None:
        user.links = []
    if panel.hwid_enabled:
        try:
            enforce_hwid(request, db, dbuser, panel=panel)
        except HTTPException:
            user.links = []
            links_hidden = True
    return HTMLResponse(
        render_template(
            SUBSCRIPTION_PAGE_TEMPLATE,
            {
                "user": user,
                "links_hidden": links_hidden,
                "profile_title": panel.sub_profile_title,
                "support_url": _valid_support_url(panel.sub_support_url),
                "subscription_url": str(request.url),
                "hwid_enabled": panel.hwid_enabled,
            },
        )
    )


def enforce_hwid(
    request: Request,
    db: Session,
    dbuser,
    panel: Optional[PanelSettingsResponse] = None,
) -> Optional[HwidCheckResult]:
    """
    Run HWID check when enabled. Returns result on success, raises 404 with
    Remnawave-compatible headers when the device is not allowed.
    Returns None when HWID feature is disabled.
    """
    panel = panel if panel is not None else _resolve_panel_settings(db)
    if not panel.hwid_enabled:
        return None

    hwid_headers = extract_hwid_headers(request)
    result = crud.check_and_register_hwid(
        db,
        dbuser,
        hwid_headers,
        request_ip=_client_ip(request),
    )

    if not result.subscription_allowed:
        raise HTTPException(
            status_code=404,
            detail="Not Found",
            headers=hwid_response_headers(result, announce=panel.hwid_max_devices_announce),
        )

    if (
        result.newly_registered
        and panel.hwid_require_device_for_xray
        and getattr(dbuser, "status", None) in (UserStatus.active, UserStatus.on_hold)
    ):
        ops = getattr(xray, "operations", None)
        if ops is not None and hasattr(ops, "add_user"):
            ops.add_user(dbuser)

    return result


def merge_hwid_headers(
    response_headers: dict,
    hwid_result: Optional[HwidCheckResult],
    panel: Optional[PanelSettingsResponse] = None,
) -> dict:
    if hwid_result is None:
        return response_headers
    announce = panel.hwid_max_devices_announce if panel is not None else HWID_MAX_DEVICES_ANNOUNCE
    response_headers.update(hwid_response_headers(hwid_result, announce=announce))
    return response_headers



def _routing_client(user_agent: str) -> Optional[str]:
    agent = (user_agent or "").lower()
    if agent.startswith("happ/"):
        return "happ"
    if agent.startswith("incy/"):
        return "incy"
    return None


def _happ_prefers_json(user_agent: str) -> bool:
    if _INCY_AGENT.match(user_agent or ""):
        return True
    match = _HAPP_VERSION.match(user_agent or "")
    if not match:
        return False
    try:
        return Version(match.group(1)) >= _HAPP_JSON_MIN
    except InvalidVersion:
        return False


def _apply_happ_routing_header(db: Session, user_agent: str, response_headers: dict) -> None:
    client = _routing_client(user_agent)
    if client is None:
        return
    settings = crud.get_client_routing_settings(db)
    if settings.happ.enabled:
        response_headers["routing"] = build_routing_link(
            settings.happ, settings.happ_updated_at, client
        )
        return
    if settings.happ_updated_at > 0:
        response_headers["routing"] = f"{client}://routing/off"


def _happ_link_response(
    db: Session,
    user: UserResponse,
    user_agent: str,
    response_headers: dict,
    prefer_json: bool = False,
) -> Optional[Response]:
    """Attach Happ/INCY routing. JSON clients get the profile in the routing header."""
    client = _routing_client(user_agent)
    if client is None:
        return None
    settings = crud.get_client_routing_settings(db)
    if settings.happ.enabled:
        if prefer_json and _happ_prefers_json(user_agent):
            conf = generate_subscription(
                user=user, config_format="v2ray-json", as_base64=False, reverse=False
            )
            conf = _with_happ_json_routing(db, conf)
            response_headers["routing"] = build_routing_link(
                settings.happ, settings.happ_updated_at, client
            )
            return Response(content=conf, media_type="application/json", headers=response_headers)
        links = generate_subscription(user=user, config_format="v2ray", as_base64=False, reverse=False)
        routing_link = build_routing_link(settings.happ, settings.happ_updated_at, client)
        payload = routing_link if not links else f"{routing_link}\n{links}"
        encoded = base64.b64encode(payload.encode("utf-8")).decode("ascii")
        return Response(content=encoded, media_type="text/plain", headers=response_headers)
    if settings.happ_updated_at > 0:
        response_headers["routing"] = f"{client}://routing/off"
    return None


def _with_mihomo_routing(db: Session, config: str) -> str:
    settings = crud.get_client_routing_settings(db)
    try:
        return apply_mihomo_routing(config, settings.mihomo)
    except ValueError:
        raise HTTPException(
            status_code=503,
            detail="Unable to apply client routing to the subscription template",
        ) from None

def _with_happ_json_routing(db: Session, config: str) -> str:
    settings = crud.get_client_routing_settings(db)
    try:
        return apply_happ_json_routing(config, settings.happ)
    except ValueError:
        raise HTTPException(
            status_code=503,
            detail="Unable to apply client routing to the subscription template",
        ) from None


@router.get("/{token}/")
@router.get("/{token}", include_in_schema=False)
def user_subscription(
    request: Request,
    db: Session = Depends(get_db),
    dbuser: UserResponse = Depends(get_validated_sub),
    user_agent: str = Header(default="")
):
    """Provides a subscription link based on the user agent (Clash, V2Ray, etc.)."""
    user: UserResponse = UserResponse.model_validate(dbuser)
    panel = _resolve_panel_settings(db)

    if prefers_html(request):
        return subscription_page(request, db, dbuser, user, panel=panel)

    hwid_result = enforce_hwid(request, db, dbuser, panel=panel)
    crud.update_user_sub(db, dbuser, user_agent)

    response_headers = merge_hwid_headers(
        _base_subscription_headers(request, user, panel=panel),
        hwid_result,
        panel=panel,
    )

    stub_message = _inactive_stub_message(user, panel)
    if stub_message is not None:
        fmt, media_type, as_b64 = _resolve_inactive_format(user_agent, panel)
        return _inactive_stub_response(stub_message, fmt, media_type, as_b64, response_headers)

    routed = _happ_link_response(db, user, user_agent, response_headers, prefer_json=True)
    if routed is not None:
        return routed

    if _CLASH_META_AGENT.match(user_agent):
        conf = generate_subscription(user=user, config_format="clash-meta", as_base64=False, reverse=False)
        return Response(content=_with_mihomo_routing(db, conf), media_type="text/yaml", headers=response_headers)

    elif re.match(r'^([Cc]lash|[Ss]tash)', user_agent):
        conf = generate_subscription(user=user, config_format="clash", as_base64=False, reverse=False)
        return Response(content=conf, media_type="text/yaml", headers=response_headers)

    elif re.match(r'^(SFA|SFI|SFM|SFT|[Kk]aring|[Hh]iddify[Nn]ext)', user_agent):
        conf = generate_subscription(user=user, config_format="sing-box", as_base64=False, reverse=False)
        return Response(content=conf, media_type="application/json", headers=response_headers)

    elif re.match(r'^(SS|SSR|SSD|SSS|Outline|Shadowsocks|SSconf)', user_agent):
        conf = generate_subscription(user=user, config_format="outline", as_base64=False, reverse=False)
        return Response(content=conf, media_type="application/json", headers=response_headers)

    elif (panel.use_custom_json_default or panel.use_custom_json_for_v2rayn) and re.match(r'^v2rayN/(\d+\.\d+)', user_agent):
        version_str = re.match(r'^v2rayN/(\d+\.\d+)', user_agent).group(1)
        if Version(version_str) >= Version("6.40"):
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=False)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        else:
            conf = generate_subscription(user=user, config_format="v2ray", as_base64=True, reverse=False)
            return Response(content=conf, media_type="text/plain", headers=response_headers)

    elif (panel.use_custom_json_default or panel.use_custom_json_for_v2rayng) and re.match(r'^v2rayNG/(\d+\.\d+\.\d+)', user_agent):
        version_str = re.match(r'^v2rayNG/(\d+\.\d+\.\d+)', user_agent).group(1)
        if Version(version_str) >= Version("1.8.29"):
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=False)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        elif Version(version_str) >= Version("1.8.18"):
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=True)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        else:
            conf = generate_subscription(user=user, config_format="v2ray", as_base64=True, reverse=False)
            return Response(content=conf, media_type="text/plain", headers=response_headers)

    elif re.match(r'^[Ss]treisand', user_agent):
        if panel.use_custom_json_default or panel.use_custom_json_for_streisand:
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=False)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        else:
            conf = generate_subscription(user=user, config_format="v2ray", as_base64=True, reverse=False)
            return Response(content=conf, media_type="text/plain", headers=response_headers)

    elif (panel.use_custom_json_default or panel.use_custom_json_for_happ) and (
        _HAPP_VERSION.match(user_agent) or _INCY_AGENT.match(user_agent)
    ):
        if _happ_prefers_json(user_agent):
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=False)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        conf = generate_subscription(user=user, config_format="v2ray", as_base64=True, reverse=False)
        return Response(content=conf, media_type="text/plain", headers=response_headers)

    else:
        if panel.use_custom_json_default:
            conf = generate_subscription(user=user, config_format="v2ray-json", as_base64=False, reverse=False)
            return Response(content=conf, media_type="application/json", headers=response_headers)
        conf = generate_subscription(user=user, config_format="v2ray", as_base64=True, reverse=False)
        return Response(content=conf, media_type="text/plain", headers=response_headers)


@router.get("/{token}/info", response_model=SubscriptionUserResponse)
def user_subscription_info(
    request: Request,
    db: Session = Depends(get_db),
    dbuser: UserResponse = Depends(get_validated_sub),
):
    """Retrieves detailed information about the user's subscription."""
    enforce_hwid(request, db, dbuser)
    return dbuser


@router.get("/{token}/usage")
def user_get_usage(
    request: Request,
    dbuser: UserResponse = Depends(get_validated_sub),
    start: str = "",
    end: str = "",
    db: Session = Depends(get_db)
):
    """Fetches the usage statistics for the user within a specified date range."""
    enforce_hwid(request, db, dbuser)
    start, end = validate_dates(start, end)

    usages = crud.get_user_usages(db, dbuser, start, end)

    return {"usages": usages, "username": dbuser.username}


@router.get("/{token}/{client_type}")
def user_subscription_with_client_type(
    request: Request,
    dbuser: UserResponse = Depends(get_validated_sub),
    client_type: str = Path(..., regex="sing-box|clash-meta|clash|outline|v2ray|v2ray-json"),
    db: Session = Depends(get_db),
    user_agent: str = Header(default="")
):
    """Provides a subscription link based on the specified client type (e.g., Clash, V2Ray)."""
    user: UserResponse = UserResponse.model_validate(dbuser)
    panel = _resolve_panel_settings(db)

    hwid_result = enforce_hwid(request, db, dbuser, panel=panel)
    crud.update_user_sub(db, dbuser, user_agent)

    response_headers = merge_hwid_headers(
        _base_subscription_headers(request, user, panel=panel),
        hwid_result,
        panel=panel,
    )

    config = client_config.get(client_type)
    stub_message = _inactive_stub_message(user, panel)
    if stub_message is not None:
        return _inactive_stub_response(
            stub_message,
            config["config_format"],
            config["media_type"],
            config["as_base64"],
            response_headers,
        )

    if client_type == "v2ray":
        routed = _happ_link_response(db, user, user_agent, response_headers)
        if routed is not None:
            return routed

    conf = generate_subscription(user=user,
                                 config_format=config["config_format"],
                                 as_base64=config["as_base64"],
                                 reverse=config["reverse"])
    if client_type == "clash-meta":
        conf = _with_mihomo_routing(db, conf)
    if client_type == "v2ray-json":
        conf = _with_happ_json_routing(db, conf)
        _apply_happ_routing_header(db, user_agent, response_headers)

    return Response(content=conf, media_type=config["media_type"], headers=response_headers)
