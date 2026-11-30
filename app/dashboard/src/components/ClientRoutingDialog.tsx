import {
  ArrowDownIcon,
  ArrowUpIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  MapIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { Badge } from "components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "components/ui/select";
import { Switch } from "components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "components/ui/tabs";
import { Textarea as UiTextarea } from "components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "components/ui/tooltip";
import { useClientRouting } from "contexts/ClientRoutingContext";
import { useDashboard } from "contexts/DashboardContext";
import { cn } from "lib/utils";
import { FC, useEffect, useState } from "react";
import {
  Controller,
  UseFieldArrayReturn,
  UseFormReturn,
  useFieldArray,
  useForm,
} from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  ClientRoutingResponse,
  ClientRoutingUpdate,
  DomainStrategy,
  HappDefaultAction,
  MihomoRuleType,
  RoutingAction,
} from "types/ClientRouting";
import {
  generateErrorMessage,
  generateSuccessMessage,
} from "utils/toastHandler";
import { Icon } from "./Icon";

const RULE_TYPES: MihomoRuleType[] = [
  "domain",
  "domain_suffix",
  "geosite",
  "geoip",
  "ip_cidr",
];
const RULE_ACTIONS: RoutingAction[] = ["proxy", "direct", "block"];
const HAPP_ACTIONS: HappDefaultAction[] = ["proxy", "direct"];
const DOMAIN_STRATEGIES: DomainStrategy[] = [
  "AsIs",
  "IPIfNonMatch",
  "IPOnDemand",
];

type FormValues = {
  happ: {
    enabled: boolean;
    default_action: HappDefaultAction;
    domain_strategy: DomainStrategy;
    geoip_url: string;
    geosite_url: string;
    direct_sites: string;
    direct_ips: string;
    proxy_sites: string;
    proxy_ips: string;
    block_sites: string;
    block_ips: string;
  };
  mihomo: {
    enabled: boolean;
    default_action: RoutingAction;
    geoip_url: string;
    geosite_url: string;
    rules: {
      type: MihomoRuleType;
      value: string;
      action: RoutingAction;
    }[];
  };
};

type RoutingForm = UseFormReturn<FormValues>;
type RoutingRules = UseFieldArrayReturn<FormValues, "mihomo.rules">;
type HappListName =
  | "happ.direct_sites"
  | "happ.direct_ips"
  | "happ.proxy_sites"
  | "happ.proxy_ips"
  | "happ.block_sites"
  | "happ.block_ips";

type DetailItem = { loc?: unknown; msg?: unknown };

const ACTION_STYLE: Record<
  RoutingAction,
  { dot: string; badge: string; border: string }
> = {
  direct: {
    dot: "bg-emerald-500",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    border: "border-l-emerald-500",
  },
  proxy: {
    dot: "bg-primary",
    badge: "border-primary/30 bg-primary/10 text-primary",
    border: "border-l-primary",
  },
  block: {
    dot: "bg-destructive",
    badge: "border-destructive/30 bg-destructive/10 text-destructive",
    border: "border-l-destructive",
  },
};

const emptyForm: FormValues = {
  happ: {
    enabled: false,
    default_action: "proxy",
    domain_strategy: "IPIfNonMatch",
    geoip_url: "",
    geosite_url: "",
    direct_sites: "",
    direct_ips: "",
    proxy_sites: "",
    proxy_ips: "",
    block_sites: "",
    block_ips: "",
  },
  mihomo: {
    enabled: false,
    default_action: "proxy",
    geoip_url: "",
    geosite_url: "",
    rules: [],
  },
};

const joinLines = (items: string[]) => items.join("\n");

const splitLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const countLines = (value?: string) => (value ? splitLines(value).length : 0);

const toForm = (settings: ClientRoutingResponse): FormValues => ({
  happ: {
    enabled: settings.happ.enabled,
    default_action: settings.happ.default_action,
    domain_strategy: settings.happ.domain_strategy,
    geoip_url: settings.happ.geoip_url,
    geosite_url: settings.happ.geosite_url,
    direct_sites: joinLines(settings.happ.direct_sites),
    direct_ips: joinLines(settings.happ.direct_ips),
    proxy_sites: joinLines(settings.happ.proxy_sites),
    proxy_ips: joinLines(settings.happ.proxy_ips),
    block_sites: joinLines(settings.happ.block_sites),
    block_ips: joinLines(settings.happ.block_ips),
  },
  mihomo: {
    enabled: settings.mihomo.enabled,
    default_action: settings.mihomo.default_action,
    geoip_url: settings.mihomo.geoip_url,
    geosite_url: settings.mihomo.geosite_url,
    rules: settings.mihomo.rules.map((rule) => ({ ...rule })),
  },
});

const toUpdate = (values: FormValues): ClientRoutingUpdate => ({
  happ: {
    enabled: values.happ.enabled,
    default_action: values.happ.default_action,
    domain_strategy: values.happ.domain_strategy,
    geoip_url: values.happ.geoip_url.trim(),
    geosite_url: values.happ.geosite_url.trim(),
    direct_sites: splitLines(values.happ.direct_sites),
    direct_ips: splitLines(values.happ.direct_ips),
    proxy_sites: splitLines(values.happ.proxy_sites),
    proxy_ips: splitLines(values.happ.proxy_ips),
    block_sites: splitLines(values.happ.block_sites),
    block_ips: splitLines(values.happ.block_ips),
  },
  mihomo: {
    enabled: values.mihomo.enabled,
    default_action: values.mihomo.default_action,
    geoip_url: values.mihomo.geoip_url.trim(),
    geosite_url: values.mihomo.geosite_url.trim(),
    rules: values.mihomo.rules.map((rule) => ({
      type: rule.type,
      value: rule.value.trim(),
      action: rule.action,
    })),
  },
});

const readDetail = (error: unknown): unknown => {
  if (!error || typeof error !== "object") return undefined;
  const response = "response" in error ? error.response : undefined;
  if (response && typeof response === "object" && "_data" in response) {
    const data = response._data;
    if (data && typeof data === "object" && "detail" in data) return data.detail;
  }
  if ("data" in error) {
    const data = error.data;
    if (data && typeof data === "object" && "detail" in data) return data.detail;
  }
  return undefined;
};

const validationMessages = (error: unknown): string[] => {
  const detail = readDetail(error);
  if (typeof detail === "string") return [detail];
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      const entry = item as DetailItem;
      const path = Array.isArray(entry?.loc) ? entry.loc.join(".") : "";
      return path ? `${path}: ${entry?.msg}` : String(entry?.msg || item);
    });
  }
  if (detail && typeof detail === "object") {
    return Object.entries(detail).map(
      ([key, message]) => `${key}: ${message}`
    );
  }
  return [];
};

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

const InfoTip: FC<{ text: string }> = ({ text }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        type="button"
        className="inline-flex items-center text-muted-foreground/70 transition-colors hover:text-foreground"
        tabIndex={-1}
      >
        <InformationCircleIcon className="h-4 w-4" />
      </button>
    </TooltipTrigger>
    <TooltipContent className="max-w-xs text-xs leading-relaxed">
      {text}
    </TooltipContent>
  </Tooltip>
);

const ProfileToggleCard: FC<{
  form: RoutingForm;
  name: "happ.enabled" | "mihomo.enabled";
  description: string;
}> = ({ form, name, description }) => {
  const { t } = useTranslation();
  const enabled = form.watch(name);

  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 rounded-xl border p-4 transition-colors",
        enabled
          ? "border-emerald-500/30 bg-emerald-500/[0.04]"
          : "border-border/80 bg-muted/25"
      )}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full transition-colors",
              enabled ? "bg-emerald-500" : "bg-muted-foreground/40"
            )}
          />
          <span className="text-sm font-semibold">
            {t("clientRouting.enabled")}
          </span>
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
            checked={field.value}
            onCheckedChange={(checked) => field.onChange(checked)}
          />
        )}
      />
    </div>
  );
};

const FieldSelect: FC<{
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; dot?: string }[];
  triggerClassName?: string;
}> = ({ label, value, onChange, options, triggerClassName }) => (
  <div className="w-full">
    {label && (
      <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
        {label}
      </Label>
    )}
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={triggerClassName}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="inline-flex items-center gap-2">
              {option.dot && (
                <span className={cn("h-2 w-2 rounded-full", option.dot)} />
              )}
              <span>{option.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

export const ClientRoutingDialog: FC = () => {
  const { isEditingClientRouting } = useDashboard();
  const { settings, isPostLoading, fetchSettings, saveSettings } =
    useClientRouting();
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [fetchError, setFetchError] = useState<unknown>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const form = useForm<FormValues>({ defaultValues: emptyForm });
  const rules = useFieldArray({ control: form.control, name: "mihomo.rules" });

  const happEnabled = form.watch("happ.enabled");
  const mihomoEnabled = form.watch("mihomo.enabled");

  const close = () => {
    if (isPostLoading) return;
    useDashboard.setState({ isEditingClientRouting: false });
  };

  useEffect(() => {
    if (!isEditingClientRouting) {
      setReady(false);
      setFetchError(null);
      setValidationErrors([]);
      return;
    }
    let active = true;
    setReady(false);
    setFetchError(null);
    setValidationErrors([]);
    fetchSettings()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((error) => {
        if (active) setFetchError(error);
      });
    return () => {
      active = false;
    };
  }, [isEditingClientRouting]);

  useEffect(() => {
    if (ready && settings) form.reset(toForm(settings));
  }, [ready, settings]);

  const retry = () => {
    setFetchError(null);
    setReady(false);
    fetchSettings()
      .then(() => setReady(true))
      .catch((error) => setFetchError(error));
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (!ready || fetchError || isPostLoading) return;
    setValidationErrors([]);
    try {
      await saveSettings(toUpdate(values));
      generateSuccessMessage(t("clientRouting.saved"));
      useDashboard.setState({ isEditingClientRouting: false });
    } catch (error) {
      const messages = validationMessages(error);
      setValidationErrors(messages);
      generateErrorMessage(error);
    }
  });

  const canSave = ready && !fetchError && !isPostLoading;

  return (
    <Dialog
      open={isEditingClientRouting}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="max-w-4xl"
        onPointerDownOutside={(event) => {
          if (isPostLoading) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (isPostLoading) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex flex-row items-center gap-2 pr-6 text-lg font-semibold">
            <Icon color="primary">
              <MapIcon className="h-5 w-5 text-white" />
            </Icon>
            {t("clientRouting.title")}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col">
          {!ready && !fetchError && (
            <div className="flex flex-row items-center justify-center gap-2.5 py-12 text-sm text-muted-foreground">
              <Spinner />
              <p>{t("clientRouting.loading")}</p>
            </div>
          )}

          {!!fetchError && (
            <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {t("clientRouting.loadError")}
                </p>
                <Button
                  className="mt-3"
                  size="sm"
                  variant="outline"
                  onClick={retry}
                  type="button"
                >
                  {t("clientRouting.retry")}
                </Button>
              </div>
            </div>
          )}

          {ready && !fetchError && (
            <fieldset
              disabled={isPostLoading}
              className="m-0 min-w-0 border-0 p-0"
            >
              <Tabs defaultValue="happ" className="w-full">
                <div className="mb-3 flex flex-col gap-2.5">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="happ" className="gap-2">
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          happEnabled
                            ? "bg-emerald-500"
                            : "bg-muted-foreground/40"
                        )}
                      />
                      <span>{t("clientRouting.happTab")}</span>
                    </TabsTrigger>
                    <TabsTrigger value="mihomo" className="gap-2">
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          mihomoEnabled
                            ? "bg-emerald-500"
                            : "bg-muted-foreground/40"
                        )}
                      />
                      <span>{t("clientRouting.mihomoTab")}</span>
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <InformationCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p className="leading-relaxed">
                      {t("clientRouting.hint.effect")}{" "}
                      {t("clientRouting.hint.geo")}
                    </p>
                  </div>
                </div>

                <div className="max-h-[58vh] overflow-y-auto pr-1">
                  <TabsContent value="happ" className="mt-0">
                    <HappFields form={form} />
                  </TabsContent>
                  <TabsContent value="mihomo" className="mt-0">
                    <MihomoFields form={form} rules={rules} />
                  </TabsContent>
                </div>
              </Tabs>
            </fieldset>
          )}

          {validationErrors.length > 0 && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-destructive">
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold">
                  {t("clientRouting.validationErrors")}
                </p>
                {validationErrors.map((message, index) => (
                  <p key={`${index}-${message}`} className="text-xs">
                    {message}
                  </p>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="mt-4 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={close}
              disabled={isPostLoading}
            >
              {t("clientRouting.cancel")}
            </Button>
            <Button size="sm" className="px-5" type="submit" disabled={!canSave}>
              {isPostLoading && <Spinner />}
              {t("clientRouting.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const HappFields: FC<{ form: RoutingForm }> = ({ form }) => {
  const { t } = useTranslation();
  const sections = ["direct", "proxy", "block"] as const;

  return (
    <div className="flex flex-col gap-4 pb-1">
      <ProfileToggleCard
        form={form}
        name="happ.enabled"
        description={t("clientRouting.hint.happJson")}
      />

      <div className="space-y-4 rounded-xl border border-border/80 bg-card/50 p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Controller
              control={form.control}
              name="happ.default_action"
              render={({ field }) => (
                <FieldSelect
                  label={t("clientRouting.defaultAction")}
                  value={field.value}
                  onChange={field.onChange}
                  options={HAPP_ACTIONS.map((action) => ({
                    value: action,
                    label: t(`clientRouting.action.${action}`),
                    dot: ACTION_STYLE[action].dot,
                  }))}
                />
              )}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t("clientRouting.defaultActionHint")}
            </p>
          </div>

          <Controller
            control={form.control}
            name="happ.domain_strategy"
            render={({ field }) => (
              <FieldSelect
                label={t("clientRouting.domainStrategy")}
                value={field.value}
                onChange={field.onChange}
                options={DOMAIN_STRATEGIES.map((strategy) => ({
                  value: strategy,
                  label: strategy,
                }))}
              />
            )}
          />
        </div>

        <div className="border-t border-border/60 pt-4">
          <UrlFields
            geoipName="happ.geoip_url"
            geositeName="happ.geosite_url"
            form={form}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {sections.map((section) => {
          const sitesValue = form.watch(`happ.${section}_sites`);
          const ipsValue = form.watch(`happ.${section}_ips`);
          const totalCount = countLines(sitesValue) + countLines(ipsValue);
          const style = ACTION_STYLE[section];

          return (
            <div
              key={section}
              className={cn(
                "rounded-xl border border-border/80 border-l-2 bg-card/50 p-4",
                style.border
              )}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold",
                      style.badge
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
                    {t(`clientRouting.section.${section}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t(`clientRouting.section.${section}Help`)}
                  </span>
                </div>
                <Badge
                  variant="secondary"
                  className="font-mono text-[11px] tabular-nums"
                >
                  {totalCount}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <ListField
                  label={t("clientRouting.sites")}
                  example={t("clientRouting.sitesExample")}
                  hint={t("clientRouting.happSitesHint")}
                  count={countLines(sitesValue)}
                  name={`happ.${section}_sites`}
                  form={form}
                />
                <ListField
                  label={t("clientRouting.ips")}
                  example={t("clientRouting.ipsExample")}
                  hint={t("clientRouting.happIpsHint")}
                  count={countLines(ipsValue)}
                  name={`happ.${section}_ips`}
                  form={form}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const MihomoFields: FC<{ form: RoutingForm; rules: RoutingRules }> = ({
  form,
  rules,
}) => {
  const { t } = useTranslation();
  const defaultAction = form.watch("mihomo.default_action");
  const matchStyle = ACTION_STYLE[defaultAction];

  const appendRule = () =>
    rules.append({ type: "domain_suffix", value: "", action: "direct" });

  return (
    <div className="flex flex-col gap-4 pb-1">
      <ProfileToggleCard
        form={form}
        name="mihomo.enabled"
        description={t("clientRouting.hint.mihomo")}
      />

      <div className="space-y-4 rounded-xl border border-border/80 bg-card/50 p-4">
        <div>
          <div className="max-w-xs">
            <Controller
              control={form.control}
              name="mihomo.default_action"
              render={({ field }) => (
                <FieldSelect
                  label={t("clientRouting.defaultAction")}
                  value={field.value}
                  onChange={field.onChange}
                  options={RULE_ACTIONS.map((action) => ({
                    value: action,
                    label: t(`clientRouting.action.${action}`),
                    dot: ACTION_STYLE[action].dot,
                  }))}
                />
              )}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("clientRouting.defaultActionHint")} {t("clientRouting.matchHint")}
          </p>
        </div>

        <div className="border-t border-border/60 pt-4">
          <UrlFields
            geoipName="mihomo.geoip_url"
            geositeName="mihomo.geosite_url"
            form={form}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/80 bg-card/50">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold">{t("clientRouting.rules")}</p>
              <Badge
                variant="secondary"
                className="font-mono text-[11px] tabular-nums"
              >
                {rules.fields.length}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("clientRouting.suffixHint")}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5"
            onClick={appendRule}
          >
            <PlusIcon className="h-4 w-4" />
            {t("clientRouting.add")}
          </Button>
        </div>

        {rules.fields.length > 0 && (
          <div className="hidden grid-cols-[28px_150px_1fr_120px_96px] items-center gap-2 border-y border-border/60 bg-muted/40 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground md:grid">
            <span className="text-center">#</span>
            <span>{t("clientRouting.ruleType")}</span>
            <span>{t("clientRouting.ruleValue")}</span>
            <span>{t("clientRouting.ruleAction")}</span>
            <span />
          </div>
        )}

        <div className="divide-y divide-border/50">
          {rules.fields.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-1 items-center gap-2 px-3 py-2.5 transition-colors hover:bg-muted/20 md:grid-cols-[28px_150px_1fr_120px_96px]"
            >
              <span className="hidden text-center font-mono text-xs text-muted-foreground md:block">
                {index + 1}
              </span>

              <Controller
                control={form.control}
                name={`mihomo.rules.${index}.type`}
                render={({ field: typeField }) => (
                  <FieldSelect
                    value={typeField.value}
                    onChange={typeField.onChange}
                    triggerClassName="h-9 font-mono text-xs"
                    options={RULE_TYPES.map((type) => ({
                      value: type,
                      label: t(`clientRouting.type.${type}`),
                    }))}
                  />
                )}
              />

              <UiInput
                className="h-9 font-mono text-xs"
                placeholder={t(
                  `clientRouting.rulePlaceholder.${form.watch(
                    `mihomo.rules.${index}.type`
                  )}`
                )}
                {...form.register(`mihomo.rules.${index}.value`)}
              />

              <Controller
                control={form.control}
                name={`mihomo.rules.${index}.action`}
                render={({ field: actionField }) => (
                  <FieldSelect
                    value={actionField.value}
                    onChange={actionField.onChange}
                    triggerClassName="h-9 text-xs font-medium"
                    options={RULE_ACTIONS.map((action) => ({
                      value: action,
                      label: t(`clientRouting.action.${action}`),
                      dot: ACTION_STYLE[action].dot,
                    }))}
                  />
                )}
              />

              <div className="flex items-center justify-end gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      aria-label={t("clientRouting.up")}
                      onClick={() => rules.move(index, index - 1)}
                      disabled={index === 0}
                    >
                      <ArrowUpIcon className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("clientRouting.up")}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      aria-label={t("clientRouting.down")}
                      onClick={() => rules.move(index, index + 1)}
                      disabled={index === rules.fields.length - 1}
                    >
                      <ArrowDownIcon className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("clientRouting.down")}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={t("clientRouting.delete")}
                      onClick={() => rules.remove(index)}
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("clientRouting.delete")}</TooltipContent>
                </Tooltip>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/25 px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
              MATCH
            </span>
            <span className="text-muted-foreground">
              {t("clientRouting.defaultActionHint")}
            </span>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold",
              matchStyle.badge
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", matchStyle.dot)} />
            {t(`clientRouting.action.${defaultAction}`)}
          </span>
        </div>

        {rules.fields.length >= 4 && (
          <div className="border-t border-border/60 px-3 py-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1.5 text-xs"
              onClick={appendRule}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              {t("clientRouting.add")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

const UrlFields: FC<{
  form: RoutingForm;
  geoipName: "happ.geoip_url" | "mihomo.geoip_url";
  geositeName: "happ.geosite_url" | "mihomo.geosite_url";
}> = ({ form, geoipName, geositeName }) => {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label
          htmlFor={geoipName}
          className="block text-xs font-medium text-muted-foreground"
        >
          {t("clientRouting.geoipUrl")}
        </Label>
        <UiInput
          id={geoipName}
          className="h-9 font-mono text-xs"
          placeholder="https://..."
          {...form.register(geoipName)}
        />
      </div>
      <div className="space-y-1.5">
        <Label
          htmlFor={geositeName}
          className="block text-xs font-medium text-muted-foreground"
        >
          {t("clientRouting.geositeUrl")}
        </Label>
        <UiInput
          id={geositeName}
          className="h-9 font-mono text-xs"
          placeholder="https://..."
          {...form.register(geositeName)}
        />
      </div>
    </div>
  );
};

const ListField: FC<{
  form: RoutingForm;
  name: HappListName;
  label: string;
  example: string;
  hint?: string;
  count: number;
}> = ({ form, name, label, example, hint, count }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Label
            htmlFor={name}
            className="text-xs font-medium text-muted-foreground"
          >
            {label}
          </Label>
          {hint && <InfoTip text={`${t("clientRouting.onePerLine")} ${hint}`} />}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground/70">
          {count}
        </span>
      </div>
      <UiTextarea
        id={name}
        rows={4}
        className="resize-y font-mono text-xs leading-relaxed"
        placeholder={example}
        {...form.register(name)}
      />
    </div>
  );
};
