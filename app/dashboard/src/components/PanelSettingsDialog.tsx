import {
  AdjustmentsHorizontalIcon,
  BellAlertIcon,
  DevicePhoneMobileIcon,
  ExclamationTriangleIcon,
  GlobeAltIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { Button } from "components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "components/ui/dialog";
import { Input as UiInput } from "components/ui/input";
import { Label } from "components/ui/label";
import { Switch } from "components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "components/ui/tabs";
import { useDashboard } from "contexts/DashboardContext";
import { cn } from "lib/utils";
import { FC, useEffect, useState } from "react";
import { Controller, UseFormReturn, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { fetch } from "service/http";
import { PanelSettings } from "types/PanelSettings";
import {
  generateErrorMessage,
  generateSuccessMessage,
} from "utils/toastHandler";
import { Icon } from "./Icon";

const defaultValues: PanelSettings = {
  hwid_enabled: true,
  hwid_fallback_device_limit: 5,
  hwid_max_devices_announce: "",
  hwid_require_device_for_xray: false,
  sub_profile_title: "Subscription",
  sub_support_url: "https://t.me/",
  sub_update_interval: 12,
  sub_hide_settings: true,
  sub_inactive_stub_enabled: true,
  sub_expired_stub_text: "⚠️ У вас закончилась подписка",
  sub_limited_stub_text: "⚠️ Закончился лимит трафика",
  sub_disabled_stub_text: "⛔ Подписка отключена",
  use_custom_json_default: true,
  use_custom_json_for_happ: false,
  use_custom_json_for_v2rayng: false,
  use_custom_json_for_v2rayn: false,
  use_custom_json_for_streisand: false,
  users_autodelete_days: -1,
  user_autodelete_include_limited_accounts: false,
  notify_status_change: true,
  notify_user_created: true,
  notify_user_updated: true,
  notify_user_deleted: true,
  notify_user_data_used_reset: true,
  notify_user_sub_revoked: true,
};

type BoolKey = {
  [K in keyof PanelSettings]: PanelSettings[K] extends boolean ? K : never;
}[keyof PanelSettings];

const Spinner = () => (
  <svg
    className="h-4 w-4 animate-spin"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

const ToggleCard: FC<{
  form: UseFormReturn<PanelSettings>;
  name: BoolKey;
  title: string;
  description: string;
  accent?: "emerald" | "amber" | "primary";
  disabled?: boolean;
}> = ({ form, name, title, description, accent = "emerald", disabled }) => {
  const checked = form.watch(name);
  const accentStyles = {
    emerald: {
      box: "border-emerald-500/30 bg-emerald-500/[0.04]",
      dot: "bg-emerald-500",
    },
    amber: {
      box: "border-amber-500/30 bg-amber-500/[0.04]",
      dot: "bg-amber-500",
    },
    primary: {
      box: "border-primary/30 bg-primary/[0.04]",
      dot: "bg-primary",
    },
  }[accent];

  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 rounded-xl border p-4 transition-colors",
        checked ? accentStyles.box : "border-border/80 bg-muted/20",
        disabled && "opacity-60"
      )}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full transition-colors",
              checked ? accentStyles.dot : "bg-muted-foreground/40"
            )}
          />
          <span className="text-sm font-semibold">{title}</span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <Controller
        name={name}
        control={form.control}
        render={({ field }) => (
          <Switch
            className="mt-0.5 shrink-0"
            disabled={disabled}
            checked={Boolean(field.value)}
            onCheckedChange={(val) => field.onChange(val)}
          />
        )}
      />
    </div>
  );
};

const CompactSwitchRow: FC<{
  form: UseFormReturn<PanelSettings>;
  name: BoolKey;
  label: string;
  disabled?: boolean;
}> = ({ form, name, label, disabled }) => (
  <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
    <span className="text-xs font-medium">{label}</span>
    <Controller
      name={name}
      control={form.control}
      render={({ field }) => (
        <Switch
          disabled={disabled}
          checked={Boolean(field.value)}
          onCheckedChange={(val) => field.onChange(val)}
        />
      )}
    />
  </div>
);

export const PanelSettingsDialog: FC = () => {
  const { isEditingPanelSettings } = useDashboard();
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fetchError, setFetchError] = useState<unknown>(null);
  const form = useForm<PanelSettings>({ defaultValues });

  const hwidEnabled = form.watch("hwid_enabled");
  const inactiveStubEnabled = form.watch("sub_inactive_stub_enabled");

  const close = () => {
    if (saving) return;
    useDashboard.setState({ isEditingPanelSettings: false });
  };

  const load = () => {
    setReady(false);
    setFetchError(null);
    return fetch<PanelSettings>("/panel-settings")
      .then((data) => {
        form.reset(data);
        setReady(true);
      })
      .catch((err) => {
        setFetchError(err);
      });
  };

  useEffect(() => {
    if (!isEditingPanelSettings) {
      setReady(false);
      setFetchError(null);
      return;
    }
    let active = true;
    setReady(false);
    setFetchError(null);
    fetch<PanelSettings>("/panel-settings")
      .then((data) => {
        if (!active) return;
        form.reset(data);
        setReady(true);
      })
      .catch((err) => {
        if (active) setFetchError(err);
      });
    return () => {
      active = false;
    };
  }, [isEditingPanelSettings]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!ready || fetchError || saving) return;
    setSaving(true);
    try {
      const payload: PanelSettings = {
        ...values,
        hwid_fallback_device_limit: Number(values.hwid_fallback_device_limit),
        sub_update_interval: Number(values.sub_update_interval),
        users_autodelete_days: Number(values.users_autodelete_days),
      };
      const saved = await fetch<PanelSettings>("/panel-settings", {
        method: "PUT",
        body: payload,
      });
      form.reset(saved);
      generateSuccessMessage(t("panelSettings.saved"));
      useDashboard.setState({ isEditingPanelSettings: false });
    } catch (err) {
      generateErrorMessage(err);
    } finally {
      setSaving(false);
    }
  });

  const canSave = ready && !fetchError && !saving;

  return (
    <Dialog
      open={isEditingPanelSettings}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="max-w-3xl"
        onPointerDownOutside={(event) => {
          if (saving) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6 text-lg font-semibold">
            <Icon color="primary">
              <AdjustmentsHorizontalIcon className="h-5 w-5 text-white" />
            </Icon>
            <span>{t("panelSettings.title")}</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col">
          {!ready && !fetchError && (
            <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-muted-foreground">
              <Spinner />
              <p>{t("panelSettings.loading")}</p>
            </div>
          )}

          {!!fetchError && (
            <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {t("panelSettings.loadError")}
                </p>
                <Button
                  className="mt-3"
                  size="sm"
                  variant="outline"
                  onClick={load}
                  type="button"
                >
                  {t("clientRouting.retry")}
                </Button>
              </div>
            </div>
          )}

          {ready && !fetchError && (
            <fieldset disabled={saving} className="m-0 min-w-0 border-0 p-0">
              <Tabs defaultValue="hwid" className="w-full">
                <TabsList className="mb-3 grid w-full grid-cols-3">
                  <TabsTrigger value="hwid" className="gap-1.5">
                    <DevicePhoneMobileIcon className="h-4 w-4" />
                    <span>{t("panelSettings.tab.hwid")}</span>
                  </TabsTrigger>
                  <TabsTrigger value="subscription" className="gap-1.5">
                    <GlobeAltIcon className="h-4 w-4" />
                    <span>{t("panelSettings.tab.subscription")}</span>
                  </TabsTrigger>
                  <TabsTrigger value="automation" className="gap-1.5">
                    <BellAlertIcon className="h-4 w-4" />
                    <span>{t("panelSettings.tab.automation")}</span>
                  </TabsTrigger>
                </TabsList>

                <div className="max-h-[58vh] overflow-y-auto pr-1">
                  {/* Tab 1: HWID */}
                  <TabsContent
                    value="hwid"
                    forceMount
                    className="mt-0 space-y-3.5 pb-1 data-[state=inactive]:hidden"
                  >
                    <ToggleCard
                      form={form}
                      name="hwid_enabled"
                      title={t("panelSettings.hwidEnabled")}
                      description={t("panelSettings.hwidEnabledHelp")}
                      accent="emerald"
                    />

                    <ToggleCard
                      form={form}
                      name="hwid_require_device_for_xray"
                      title={t("panelSettings.hwidRequireForXray")}
                      description={t("panelSettings.hwidRequireForXrayHelp")}
                      accent="amber"
                      disabled={!hwidEnabled}
                    />

                    <div className="space-y-3.5 rounded-xl border border-border/80 bg-card/50 p-4">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-hwid-limit"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.hwidFallbackLimit")}
                          </Label>
                          <UiInput
                            id="ps-hwid-limit"
                            type="number"
                            min={1}
                            max={1000}
                            className="h-9"
                            {...form.register("hwid_fallback_device_limit", {
                              valueAsNumber: true,
                            })}
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {t("panelSettings.hwidFallbackLimitHelp")}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-hwid-announce"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.hwidAnnounce")}
                          </Label>
                          <UiInput
                            id="ps-hwid-announce"
                            type="text"
                            maxLength={500}
                            placeholder={t("panelSettings.hwidAnnouncePlaceholder")}
                            className="h-9"
                            {...form.register("hwid_max_devices_announce")}
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {t("panelSettings.hwidAnnounceHelp")}
                          </p>
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  {/* Tab 2: Subscription */}
                  <TabsContent
                    value="subscription"
                    forceMount
                    className="mt-0 space-y-3.5 pb-1 data-[state=inactive]:hidden"
                  >
                    <ToggleCard
                      form={form}
                      name="sub_hide_settings"
                      title={t("panelSettings.subHideSettings")}
                      description={t("panelSettings.subHideSettingsHelp")}
                      accent="primary"
                    />

                    <ToggleCard
                      form={form}
                      name="sub_inactive_stub_enabled"
                      title={t("panelSettings.subInactiveStub")}
                      description={t("panelSettings.subInactiveStubHelp")}
                      accent="amber"
                    />

                    {inactiveStubEnabled && (
                      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/80 bg-card/50 p-4 sm:grid-cols-3">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-stub-expired"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.stubExpired")}
                          </Label>
                          <UiInput
                            id="ps-stub-expired"
                            type="text"
                            maxLength={200}
                            className="h-9 text-xs"
                            {...form.register("sub_expired_stub_text")}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-stub-limited"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.stubLimited")}
                          </Label>
                          <UiInput
                            id="ps-stub-limited"
                            type="text"
                            maxLength={200}
                            className="h-9 text-xs"
                            {...form.register("sub_limited_stub_text")}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-stub-disabled"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.stubDisabled")}
                          </Label>
                          <UiInput
                            id="ps-stub-disabled"
                            type="text"
                            maxLength={200}
                            className="h-9 text-xs"
                            {...form.register("sub_disabled_stub_text")}
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-3.5 rounded-xl border border-border/80 bg-card/50 p-4">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-sub-title"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.subProfileTitle")}
                          </Label>
                          <UiInput
                            id="ps-sub-title"
                            type="text"
                            maxLength={128}
                            className="h-9"
                            {...form.register("sub_profile_title")}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-sub-interval"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.subUpdateInterval")}
                          </Label>
                          <UiInput
                            id="ps-sub-interval"
                            type="number"
                            min={1}
                            max={720}
                            className="h-9"
                            {...form.register("sub_update_interval", {
                              valueAsNumber: true,
                            })}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label
                          htmlFor="ps-sub-support"
                          className="block text-xs font-medium text-muted-foreground"
                        >
                          {t("panelSettings.subSupportUrl")}
                        </Label>
                        <UiInput
                          id="ps-sub-support"
                          type="text"
                          maxLength={500}
                          placeholder="https://t.me/your_support"
                          className="h-9 font-mono text-xs"
                          {...form.register("sub_support_url")}
                        />
                      </div>
                    </div>

                    <div className="space-y-3 rounded-xl border border-border/80 bg-card/50 p-4">
                      <div className="flex items-center gap-2">
                        <ShieldCheckIcon className="h-4 w-4 text-primary" />
                        <p className="text-sm font-semibold">
                          {t("panelSettings.customJsonSection")}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("panelSettings.customJsonHelp")}
                      </p>
                      <CompactSwitchRow
                        form={form}
                        name="use_custom_json_default"
                        label={t("panelSettings.useCustomJsonDefault")}
                      />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <CompactSwitchRow
                          form={form}
                          name="use_custom_json_for_happ"
                          label="Happ / INCY"
                        />
                        <CompactSwitchRow
                          form={form}
                          name="use_custom_json_for_v2rayng"
                          label="v2rayNG"
                        />
                        <CompactSwitchRow
                          form={form}
                          name="use_custom_json_for_v2rayn"
                          label="v2rayN"
                        />
                        <CompactSwitchRow
                          form={form}
                          name="use_custom_json_for_streisand"
                          label="Streisand"
                        />
                      </div>
                    </div>
                  </TabsContent>

                  {/* Tab 3: Automation & Notifications */}
                  <TabsContent
                    value="automation"
                    forceMount
                    className="mt-0 space-y-3.5 pb-1 data-[state=inactive]:hidden"
                  >
                    <div className="space-y-3.5 rounded-xl border border-border/80 bg-card/50 p-4">
                      <div className="space-y-1">
                        <p className="text-sm font-semibold">
                          {t("panelSettings.autodeleteTitle")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("panelSettings.autodeleteHelp")}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 items-end gap-3.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="ps-autodelete-days"
                            className="block text-xs font-medium text-muted-foreground"
                          >
                            {t("panelSettings.autodeleteDays")}
                          </Label>
                          <UiInput
                            id="ps-autodelete-days"
                            type="number"
                            min={-1}
                            max={3650}
                            className="h-9"
                            {...form.register("users_autodelete_days", {
                              valueAsNumber: true,
                            })}
                          />
                        </div>

                        <CompactSwitchRow
                          form={form}
                          name="user_autodelete_include_limited_accounts"
                          label={t("panelSettings.autodeleteIncludeLimited")}
                        />
                      </div>
                    </div>

                    <div className="space-y-3 rounded-xl border border-border/80 bg-card/50 p-4">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold">
                          {t("panelSettings.notificationsTitle")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("panelSettings.notificationsHelp")}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <CompactSwitchRow
                          form={form}
                          name="notify_status_change"
                          label={t("panelSettings.notifyStatusChange")}
                        />
                        <CompactSwitchRow
                          form={form}
                          name="notify_user_created"
                          label={t("panelSettings.notifyUserCreated")}
                        />
                        <CompactSwitchRow
                          form={form}
                          name="notify_user_updated"
                          label={t("panelSettings.notifyUserUpdated")}
                        />
                        <CompactSwitchRow
                          form={form}
                          name="notify_user_deleted"
                          label={t("panelSettings.notifyUserDeleted")}
                        />
                        <CompactSwitchRow
                          form={form}
                          name="notify_user_data_used_reset"
                          label={t("panelSettings.notifyUserUsageReset")}
                        />
                        <CompactSwitchRow
                          form={form}
                          name="notify_user_sub_revoked"
                          label={t("panelSettings.notifyUserSubRevoked")}
                        />
                      </div>
                    </div>
                  </TabsContent>
                </div>
              </Tabs>
            </fieldset>
          )}

          <DialogFooter className="mt-4 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={close}
              disabled={saving}
            >
              {t("cancel")}
            </Button>
            <Button size="sm" className="px-5" type="submit" disabled={!canSave}>
              {saving && <Spinner />}
              {t("core.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
