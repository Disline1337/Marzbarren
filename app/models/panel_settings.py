from typing import Any

from pydantic import BaseModel, Field, field_validator

import config as app_config


def _parse_int(value: Any, default: int) -> int:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return default


def _default_sub_update_interval() -> int:
    parsed = _parse_int(app_config.SUB_UPDATE_INTERVAL, 12)
    return max(1, min(720, parsed))


def _default_hwid_fallback_limit() -> int:
    return max(1, min(1000, _parse_int(app_config.HWID_FALLBACK_DEVICE_LIMIT, 5)))


def _default_autodelete_days() -> int:
    return max(-1, min(3650, _parse_int(app_config.USERS_AUTODELETE_DAYS, -1)))


class PanelSettingsUpdate(BaseModel):
    # HWID & devices
    hwid_enabled: bool = Field(default_factory=lambda: bool(app_config.HWID_ENABLED))
    hwid_fallback_device_limit: int = Field(
        default_factory=_default_hwid_fallback_limit,
        ge=1,
        le=1000,
    )
    hwid_max_devices_announce: str = Field(
        default_factory=lambda: str(app_config.HWID_MAX_DEVICES_ANNOUNCE or ""),
        max_length=500,
    )
    hwid_require_device_for_xray: bool = Field(
        default_factory=lambda: bool(app_config.HWID_REQUIRE_DEVICE_FOR_XRAY)
    )

    # Subscription & clients
    sub_profile_title: str = Field(
        default_factory=lambda: str(app_config.SUB_PROFILE_TITLE or "Subscription"),
        max_length=128,
    )
    sub_support_url: str = Field(
        default_factory=lambda: str(app_config.SUB_SUPPORT_URL or ""),
        max_length=500,
    )
    sub_update_interval: int = Field(
        default_factory=_default_sub_update_interval,
        ge=1,
        le=720,
    )
    sub_hide_settings: bool = Field(
        default_factory=lambda: bool(app_config.SUB_HIDE_SETTINGS)
    )
    sub_inactive_stub_enabled: bool = Field(
        default_factory=lambda: bool(app_config.SUB_INACTIVE_STUB_ENABLED)
    )
    sub_expired_stub_text: str = Field(
        default_factory=lambda: str(app_config.SUB_EXPIRED_STUB_TEXT or "⚠️ У вас закончилась подписка"),
        max_length=200,
    )
    sub_limited_stub_text: str = Field(
        default_factory=lambda: str(app_config.SUB_LIMITED_STUB_TEXT or "⚠️ Закончился лимит трафика"),
        max_length=200,
    )
    sub_disabled_stub_text: str = Field(
        default_factory=lambda: str(app_config.SUB_DISABLED_STUB_TEXT or "⛔ Подписка отключена"),
        max_length=200,
    )
    use_custom_json_default: bool = Field(
        default_factory=lambda: bool(app_config.USE_CUSTOM_JSON_DEFAULT)
    )
    use_custom_json_for_happ: bool = Field(
        default_factory=lambda: bool(app_config.USE_CUSTOM_JSON_FOR_HAPP)
    )
    use_custom_json_for_v2rayng: bool = Field(
        default_factory=lambda: bool(app_config.USE_CUSTOM_JSON_FOR_V2RAYNG)
    )
    use_custom_json_for_v2rayn: bool = Field(
        default_factory=lambda: bool(app_config.USE_CUSTOM_JSON_FOR_V2RAYN)
    )
    use_custom_json_for_streisand: bool = Field(
        default_factory=lambda: bool(app_config.USE_CUSTOM_JSON_FOR_STREISAND)
    )

    # Users & notifications
    users_autodelete_days: int = Field(
        default_factory=_default_autodelete_days,
        ge=-1,
        le=3650,
    )
    user_autodelete_include_limited_accounts: bool = Field(
        default_factory=lambda: bool(app_config.USER_AUTODELETE_INCLUDE_LIMITED_ACCOUNTS)
    )
    notify_status_change: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_STATUS_CHANGE)
    )
    notify_user_created: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_USER_CREATED)
    )
    notify_user_updated: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_USER_UPDATED)
    )
    notify_user_deleted: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_USER_DELETED)
    )
    notify_user_data_used_reset: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_USER_DATA_USED_RESET)
    )
    notify_user_sub_revoked: bool = Field(
        default_factory=lambda: bool(app_config.NOTIFY_USER_SUB_REVOKED)
    )

    @field_validator(
        "sub_profile_title",
        "sub_support_url",
        "hwid_max_devices_announce",
        "sub_expired_stub_text",
        "sub_limited_stub_text",
        "sub_disabled_stub_text",
    )
    @classmethod
    def _clean_header_text(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if "\r" in cleaned or "\n" in cleaned:
            raise ValueError("Line breaks are not allowed")
        return cleaned


class PanelSettingsResponse(PanelSettingsUpdate):
    pass
