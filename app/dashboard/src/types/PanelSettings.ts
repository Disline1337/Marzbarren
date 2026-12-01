export type PanelSettings = {
  // HWID & devices
  hwid_enabled: boolean;
  hwid_fallback_device_limit: number;
  hwid_max_devices_announce: string;
  hwid_require_device_for_xray: boolean;

  // Subscription & clients
  sub_profile_title: string;
  sub_support_url: string;
  sub_update_interval: number;
  sub_hide_settings: boolean;
  sub_inactive_stub_enabled: boolean;
  sub_expired_stub_text: string;
  sub_limited_stub_text: string;
  sub_disabled_stub_text: string;
  use_custom_json_default: boolean;
  use_custom_json_for_happ: boolean;
  use_custom_json_for_v2rayng: boolean;
  use_custom_json_for_v2rayn: boolean;
  use_custom_json_for_streisand: boolean;

  // Users & notifications
  users_autodelete_days: number;
  user_autodelete_include_limited_accounts: boolean;
  notify_status_change: boolean;
  notify_user_created: boolean;
  notify_user_updated: boolean;
  notify_user_deleted: boolean;
  notify_user_data_used_reset: boolean;
  notify_user_sub_revoked: boolean;
};
