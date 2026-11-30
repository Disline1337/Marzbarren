import {
  ArrowPathIcon,
  ChartPieIcon,
  DevicePhoneMobileIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  KeyIcon,
  PencilIcon,
  UserIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import { zodResolver } from "@hookform/resolvers/zod";
import classNames from "classnames";
import { Badge } from "components/ui/badge";
import { Button } from "components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "components/ui/dialog";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "components/ui/tooltip";
import { resetStrategy } from "constants/UserSettings";
import { FilterUsageType, useDashboard } from "contexts/DashboardContext";
import dayjs from "dayjs";
import { cn } from "lib/utils";
import { useTheme } from "next-themes";
import { FC, useEffect, useState } from "react";
import ReactApexChart from "react-apexcharts";
import ReactDatePicker from "react-datepicker";
import { Controller, FormProvider, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  ProxyKeys,
  ProxyType,
  Status as UserStatusType,
  User,
  UserCreate,
  UserInbounds,
} from "types/User";
import { relativeExpiryDate } from "utils/dateFormatter";
import { formatBytes } from "utils/formatByte";
import { generateSuccessMessage } from "utils/toastHandler";
import { z } from "zod";
import { DeleteIcon } from "./DeleteUserModal";
import { ReloadIcon } from "./Filters";
import { HwidDevices } from "./HwidDevices";
import { Icon } from "./Icon";
import { Input } from "./Input";
import { RadioGroup } from "./RadioGroup";
import { StatusBadge } from "./StatusBadge";
import { Textarea } from "./Textarea";
import { UsageFilter, createUsageConfig } from "./UsageFilter";

export type UserDialogProps = {};

export type FormType = Pick<UserCreate, keyof UserCreate> & {
  selected_proxies: ProxyKeys;
};

const formatUser = (user: User): FormType => {
  return {
    ...user,
    data_limit: user.data_limit
      ? Number((user.data_limit / 1073741824).toFixed(5))
      : user.data_limit,
    on_hold_expire_duration: user.on_hold_expire_duration
      ? Number(user.on_hold_expire_duration / (24 * 60 * 60))
      : user.on_hold_expire_duration,
    selected_proxies: Object.keys(user.proxies) as ProxyKeys,
  };
};

const getDefaultValues = (): FormType => {
  const defaultInbounds = Object.fromEntries(useDashboard.getState().inbounds);
  const inbounds: UserInbounds = {};
  for (const key in defaultInbounds) {
    inbounds[key] = defaultInbounds[key].map((i) => i.tag);
  }
  return {
    selected_proxies: Object.keys(defaultInbounds) as ProxyKeys,
    data_limit: null,
    expire: null,
    username: "",
    data_limit_reset_strategy: "no_reset",
    status: "active",
    on_hold_expire_duration: null,
    note: "",
    hwid_device_limit: null,
    inbounds,
    proxies: {
      vless: { id: "", flow: "" },
      vmess: { id: "" },
      trojan: { password: "" },
      shadowsocks: { password: "", method: "chacha20-ietf-poly1305" },
      hysteria: { auth: "" },
    },
  };
};

const mergeProxies = (
  proxyKeys: ProxyKeys,
  proxyType: ProxyType | undefined
): ProxyType => {
  const proxies: ProxyType = proxyKeys.reduce(
    (ac, a) => ({ ...ac, [a]: {} }),
    {}
  );
  if (!proxyType) return proxies;
  proxyKeys.forEach((proxy) => {
    if (proxyType[proxy]) {
      proxies[proxy] = proxyType[proxy];
    }
  });
  return proxies;
};

const baseSchema = {
  username: z.string().min(1, { message: "Required" }),
  selected_proxies: z.array(z.string()).refine((value) => value.length > 0, {
    message: "userDialog.selectOneProtocol",
  }),
  note: z.string().nullable(),
  proxies: z
    .record(z.string(), z.record(z.string(), z.any()))
    .transform((ins) => {
      const deleteIfEmpty = (obj: unknown, key: string) => {
        if (!obj || typeof obj !== "object" || !(key in obj)) return;
        const record = obj as Record<string, unknown>;
        if (record[key] === "") delete record[key];
      };
      deleteIfEmpty(ins.vmess, "id");
      deleteIfEmpty(ins.vless, "id");
      deleteIfEmpty(ins.trojan, "password");
      deleteIfEmpty(ins.shadowsocks, "password");
      deleteIfEmpty(ins.shadowsocks, "method");
      deleteIfEmpty(ins.hysteria, "auth");
      return ins;
    }),
  data_limit: z
    .string()
    .min(0)
    .or(z.number())
    .nullable()
    .transform((str) => {
      if (str) return Number((parseFloat(String(str)) * 1073741824).toFixed(5));
      return 0;
    }),
  expire: z.number().nullable(),
  data_limit_reset_strategy: z.string(),
  inbounds: z.record(z.string(), z.array(z.string())).transform((ins) => {
    Object.keys(ins).forEach((protocol) => {
      if (Array.isArray(ins[protocol]) && !ins[protocol]?.length)
        delete ins[protocol];
    });
    return ins;
  }),
  hwid_device_limit: z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((v) => {
      if (v === "" || v === undefined || v === null) return null;
      return Number(v);
    })
    .refine((v) => v === null || (Number.isSafeInteger(v) && v >= 0), {
      message: "userDialog.hwidInvalidLimit",
    }),
};

const schema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("active"),
    ...baseSchema,
  }),
  z.object({
    status: z.literal("disabled"),
    ...baseSchema,
  }),
  z.object({
    status: z.literal("limited"),
    ...baseSchema,
  }),
  z.object({
    status: z.literal("expired"),
    ...baseSchema,
  }),
  z.object({
    status: z.literal("on_hold"),
    on_hold_expire_duration: z.coerce
      .number()
      .min(0.1, "Required")
      .transform((d) => {
        return d * (24 * 60 * 60);
      }),
    ...baseSchema,
  }),
]);

const ErrorAlert = ({
  error,
  className,
}: {
  error: string;
  className?: string;
}) => (
  <div
    className={classNames(
      "flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive",
      className
    )}
  >
    <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
    <span>{error}</span>
  </div>
);

export const UserDialog: FC<UserDialogProps> = () => {
  const {
    editingUser,
    isCreatingNewUser,
    onCreateUser,
    editUser,
    fetchUserUsage,
    onEditingUser,
    createUser,
    onDeletingUser,
    inbounds,
  } = useDashboard();
  const isEditing = !!editingUser;
  const isOpen = isCreatingNewUser || isEditing;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>("");
  const [activeTab, setActiveTab] = useState<"general" | "devices" | "usage">(
    "general"
  );
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const colorMode = theme === "dark" ? "dark" : "light";

  const form = useForm<FormType>({
    defaultValues: getDefaultValues(),
    resolver: zodResolver(schema),
  });

  useEffect(
    () =>
      useDashboard.subscribe(
        (state) => state.inbounds,
        () => {
          form.reset(getDefaultValues());
        }
      ),
    []
  );

  const [dataLimit, userStatus, selectedProxies] = useWatch({
    control: form.control,
    name: ["data_limit", "status", "selected_proxies"],
  });

  const usageTitle = t("userDialog.total");
  const [usage, setUsage] = useState(createUsageConfig(colorMode, usageTitle));
  const [usageFilter, setUsageFilter] = useState("1m");
  const fetchUsageWithFilter = (query: FilterUsageType) => {
    fetchUserUsage(editingUser!, query).then((data: unknown) => {
      const usages =
        data &&
        typeof data === "object" &&
        "usages" in data &&
        data.usages &&
        typeof data.usages === "object"
          ? (data.usages as Record<
              string,
              { used_traffic: number; node_name: string }
            >)
          : {};
      const labels = [];
      const series = [];
      for (const key in usages) {
        series.push(usages[key].used_traffic);
        labels.push(usages[key].node_name);
      }
      setUsage(createUsageConfig(colorMode, usageTitle, series, labels));
    });
  };

  useEffect(() => {
    if (editingUser) {
      setActiveTab("general");
      form.reset(formatUser(editingUser));

      fetchUsageWithFilter({
        start: dayjs().utc().subtract(30, "day").format("YYYY-MM-DDTHH:00:00"),
      });
    }
  }, [editingUser]);

  const submit = (values: FormType) => {
    setLoading(true);
    const methods = { edited: editUser, created: createUser };
    const method = isEditing ? "edited" : "created";
    setError(null);

    const { selected_proxies, ...rest } = values;

    let body: UserCreate = {
      ...rest,
      data_limit: values.data_limit,
      proxies: mergeProxies(selected_proxies, values.proxies),
      data_limit_reset_strategy:
        values.data_limit && values.data_limit > 0
          ? values.data_limit_reset_strategy
          : "no_reset",
      status:
        values.status === "active" ||
        values.status === "disabled" ||
        values.status === "on_hold"
          ? values.status
          : "active",
    };

    methods[method](body)
      .then(() => {
        generateSuccessMessage(
          t(isEditing ? "userDialog.userEdited" : "userDialog.userCreated", {
            username: values.username,
          })
        );
        onClose();
      })
      .catch((err) => {
        setActiveTab("general");
        if (err?.response?.status === 409 || err?.response?.status === 400)
          setError(err?.response?._data?.detail);
        if (err?.response?.status === 422) {
          Object.keys(err.response._data.detail).forEach((key) => {
            setError(err?.response._data.detail[key] as string);
            form.setError(
              key as "proxies" | "username" | "data_limit" | "expire",
              {
                type: "custom",
                message: err.response._data.detail[key],
              }
            );
          });
        }
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const onInvalid = () => {
    setActiveTab("general");
  };

  const onClose = () => {
    form.reset(getDefaultValues());
    onCreateUser(false);
    onEditingUser(null);
    setError(null);
    setActiveTab("general");
    setUsageFilter("1m");
  };

  const handleResetUsage = () => {
    useDashboard.setState({ resetUsageUser: editingUser });
  };

  const handleRevokeSubscription = () => {
    useDashboard.setState({ revokeSubscriptionUser: editingUser });
  };

  const disabled = loading;
  const isOnHold = userStatus === "on_hold";
  const hasDataLimit = !!(dataLimit && Number(dataLimit) > 0);
  const availableProtocolsCount = Array.from(inbounds.values()).filter(
    (list) => list.length > 0
  ).length;

  const [randomUsernameLoading, setrandomUsernameLoading] = useState(false);

  const createRandomUsername = (): string => {
    setrandomUsernameLoading(true);
    let result = "";
    const characters =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const charactersLength = characters.length;
    let counter = 0;
    while (counter < 6) {
      result += characters.charAt(Math.floor(Math.random() * charactersLength));
      counter += 1;
    }
    return result;
  };

  const generalFormContent = (
    <div className="grid grid-cols-1 gap-4 pb-1 md:grid-cols-2">
      {/* Left column: account, limits, note */}
      <div className="flex flex-col gap-3.5">
        {/* Account & Status card */}
        <div className="space-y-3.5 rounded-xl border border-border/80 bg-card/50 p-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <Label className="text-xs font-medium text-muted-foreground">
                {t("username")}
              </Label>
              {!isEditing && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  onClick={() => {
                    const randomUsername = createRandomUsername();
                    form.setValue("username", randomUsername);
                    setTimeout(() => {
                      setrandomUsernameLoading(false);
                    }, 350);
                  }}
                >
                  <ReloadIcon
                    className={classNames("h-3.5 w-3.5", {
                      "animate-spin": randomUsernameLoading,
                    })}
                  />
                </button>
              )}
            </div>
            <Input
              type="text"
              className={cn("h-9", isEditing && "font-mono text-xs")}
              error={form.formState.errors.username?.message}
              disabled={disabled || isEditing}
              {...form.register("username")}
            />
          </div>

          {isEditing ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
              <StatusBadge
                compact
                status={(userStatus || "active") as UserStatusType}
              />
              <Controller
                name="status"
                control={form.control}
                render={({ field }) => (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Switch
                          checked={field.value === "active"}
                          onCheckedChange={(checked) => {
                            field.onChange(checked ? "active" : "disabled");
                          }}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t(`status.${field.value}`)}
                    </TooltipContent>
                  </Tooltip>
                )}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
              <span className="text-xs font-medium">
                {t("userDialog.onHold")}
              </span>
              <Controller
                name="status"
                control={form.control}
                render={({ field }) => (
                  <Switch
                    checked={field.value === "on_hold"}
                    onCheckedChange={(checked) => {
                      field.onChange(checked ? "on_hold" : "active");
                    }}
                  />
                )}
              />
            </div>
          )}
        </div>

        {/* Limits & Expiry card */}
        <div className="space-y-3.5 rounded-xl border border-border/80 bg-card/50 p-4">
          <div
            className={cn(
              "grid grid-cols-1 gap-3",
              hasDataLimit && "sm:grid-cols-2"
            )}
          >
            <div>
              <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                {t("userDialog.dataLimit")}
              </Label>
              <Controller
                control={form.control}
                name="data_limit"
                render={({ field }) => (
                  <Input
                    className="h-9"
                    endAdornment="GB"
                    type="number"
                    onChange={field.onChange}
                    disabled={disabled}
                    error={form.formState.errors.data_limit?.message}
                    value={field.value ? String(field.value) : ""}
                  />
                )}
              />
            </div>

            {hasDataLimit && (
              <div>
                <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  {t("userDialog.periodicUsageReset")}
                </Label>
                <Controller
                  control={form.control}
                  name="data_limit_reset_strategy"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={disabled}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {resetStrategy.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {t("userDialog.resetStrategy" + s.title)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            )}
          </div>

          <div>
            <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
              {isOnHold
                ? t("userDialog.onHoldExpireDuration")
                : t("userDialog.expiryDate")}
            </Label>

            {isOnHold ? (
              <Controller
                control={form.control}
                name="on_hold_expire_duration"
                render={({ field }) => (
                  <Input
                    className="h-9"
                    endAdornment={t("userDialog.days")}
                    type="number"
                    onChange={(event) => {
                      form.setValue("expire", null);
                      field.onChange(event);
                    }}
                    disabled={disabled}
                    error={
                      form.formState.errors.on_hold_expire_duration?.message
                    }
                    value={field.value ? String(field.value) : ""}
                  />
                )}
              />
            ) : (
              <Controller
                name="expire"
                control={form.control}
                render={({ field }) => {
                  function createDateAsUTC(num: number) {
                    return dayjs(dayjs(num * 1000).utc()).toDate();
                  }
                  const { status, time } = relativeExpiryDate(field.value);
                  return (
                    <>
                      <ReactDatePicker
                        locale={i18n.language.toLocaleLowerCase()}
                        dateFormat={t("dateFormat")}
                        minDate={new Date()}
                        selected={
                          field.value
                            ? createDateAsUTC(field.value)
                            : undefined
                        }
                        onChange={(date: Date) => {
                          form.setValue("on_hold_expire_duration", null);
                          field.onChange({
                            target: {
                              value: date
                                ? dayjs(
                                    dayjs(date)
                                      .set("hour", 23)
                                      .set("minute", 59)
                                      .set("second", 59)
                                  )
                                    .utc()
                                    .valueOf() / 1000
                                : 0,
                              name: "expire",
                            },
                          });
                        }}
                        customInput={
                          <Input
                            className="h-9"
                            type="text"
                            clearable
                            disabled={disabled}
                            error={form.formState.errors.expire?.message}
                          />
                        }
                      />
                      {field.value ? (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {t(status, { time: time })}
                        </p>
                      ) : null}
                    </>
                  );
                }}
              />
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <Label
                htmlFor="hwid-device-limit"
                className="text-xs font-medium text-muted-foreground"
              >
                {t("userDialog.hwidDeviceLimit")}
              </Label>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    tabIndex={-1}
                    className="inline-flex text-muted-foreground/70 transition-colors hover:text-foreground"
                  >
                    <InformationCircleIcon className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs leading-relaxed">
                  {t("userDialog.hwidDeviceLimitHelp")}
                </TooltipContent>
              </Tooltip>
            </div>
            <Controller
              control={form.control}
              name="hwid_device_limit"
              render={({ field }) => (
                <Input
                  id="hwid-device-limit"
                  className="h-9"
                  type="number"
                  placeholder={t("userDialog.hwidDeviceLimitPlaceholder")}
                  disabled={disabled}
                  value={
                    field.value === null || field.value === undefined
                      ? ""
                      : String(field.value)
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    field.onChange(v === "" ? null : v);
                  }}
                  error={
                    form.formState.errors.hwid_device_limit
                      ? t("userDialog.hwidInvalidLimit")
                      : undefined
                  }
                />
              )}
            />
          </div>
        </div>

        {/* Note card */}
        <div className="rounded-xl border border-border/80 bg-card/50 p-4">
          <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
            {t("userDialog.note")}
          </Label>
          <Textarea
            rows={2}
            className="min-h-[64px] resize-y text-xs"
            error={form.formState.errors?.note?.message}
            {...form.register("note")}
          />
        </div>
      </div>

      {/* Right column: protocols */}
      <div className="flex flex-col rounded-xl border border-border/80 bg-card/50 p-4">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <Label className="text-xs font-medium text-muted-foreground">
            {t("userDialog.protocols")}
          </Label>
          <Badge
            variant="secondary"
            className="font-mono text-[11px] tabular-nums"
          >
            {(selectedProxies || []).length} / {availableProtocolsCount || 5}
          </Badge>
        </div>
        <div className="md:relative md:min-h-[360px] md:flex-1">
          <div className="p-0.5 md:absolute md:inset-0 md:overflow-y-auto md:pr-1.5">
            <Controller
              control={form.control}
              name="selected_proxies"
              render={({ field }) => (
                <RadioGroup
                  list={[
                    {
                      title: "vmess",
                      description: t("userDialog.vmessDesc"),
                    },
                    {
                      title: "vless",
                      description: t("userDialog.vlessDesc"),
                    },
                    {
                      title: "trojan",
                      description: t("userDialog.trojanDesc"),
                    },
                    {
                      title: "shadowsocks",
                      description: t("userDialog.shadowsocksDesc"),
                    },
                    {
                      title: "hysteria",
                      description: t("userDialog.hysteriaDesc"),
                    },
                  ]}
                  disabled={disabled}
                  {...field}
                />
              )}
            />
            {form.formState.errors.selected_proxies?.message && (
              <p className="mt-2 text-xs text-destructive">
                {t(form.formState.errors.selected_proxies?.message as string)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-4xl">
        <FormProvider {...form}>
          <form onSubmit={form.handleSubmit(submit, onInvalid)}>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-7">
                <div className="flex items-center gap-2.5">
                  <Icon color="primary">
                    {isEditing ? (
                      <PencilIcon className="h-5 w-5 text-white" />
                    ) : (
                      <UserPlusIcon className="h-5 w-5 text-white" />
                    )}
                  </Icon>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold">
                      {isEditing
                        ? editingUser.username
                        : t("createNewUser")}
                    </span>
                    {isEditing && (
                      <StatusBadge
                        compact
                        status={(userStatus || editingUser.status) as UserStatusType}
                      />
                    )}
                  </div>
                </div>
                {isEditing && (
                  <span className="rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                    {formatBytes(editingUser.used_traffic || 0)}
                    {" / "}
                    {editingUser.data_limit
                      ? formatBytes(editingUser.data_limit)
                      : "∞"}
                  </span>
                )}
              </DialogTitle>
            </DialogHeader>

            <div className="mt-4">
              {isEditing ? (
                <Tabs
                  value={activeTab}
                  onValueChange={(value) =>
                    setActiveTab(value as "general" | "devices" | "usage")
                  }
                  className="w-full"
                >
                  <TabsList className="mb-3 grid w-full grid-cols-3">
                    <TabsTrigger value="general" className="gap-1.5">
                      <UserIcon className="h-4 w-4" />
                      <span>{t("userDialog.general")}</span>
                    </TabsTrigger>
                    <TabsTrigger value="devices" className="gap-1.5">
                      <DevicePhoneMobileIcon className="h-4 w-4" />
                      <span>{t("userDialog.hwidDevices")}</span>
                      {typeof editingUser.hwid_device_count === "number" && (
                        <span className="rounded-full bg-muted-foreground/15 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                          {editingUser.hwid_device_count}
                        </span>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="usage" className="gap-1.5">
                      <ChartPieIcon className="h-4 w-4" />
                      <span>{t("userDialog.usage")}</span>
                    </TabsTrigger>
                  </TabsList>

                  <div className="max-h-[60vh] overflow-y-auto pr-1">
                    <TabsContent
                      value="general"
                      forceMount
                      className="mt-0 data-[state=inactive]:hidden"
                    >
                      {generalFormContent}
                    </TabsContent>

                    <TabsContent value="devices" className="mt-0">
                      {editingUser?.username && (
                        <HwidDevices
                          key={editingUser.username}
                          username={editingUser.username}
                          disabled={disabled}
                          limit={form.watch("hwid_device_limit")}
                        />
                      )}
                    </TabsContent>

                    <TabsContent value="usage" className="mt-0">
                      <div className="flex flex-col items-center gap-5 rounded-xl border border-border/80 bg-card/50 p-5">
                        <UsageFilter
                          defaultValue={usageFilter}
                          onChange={(filter, query) => {
                            setUsageFilter(filter);
                            fetchUsageWithFilter(query);
                          }}
                        />
                        <div className="w-full max-w-md">
                          <ReactApexChart
                            options={usage.options}
                            series={usage.series}
                            type="donut"
                          />
                        </div>
                      </div>
                    </TabsContent>
                  </div>
                </Tabs>
              ) : (
                <div className="max-h-[65vh] overflow-y-auto pr-1">
                  {generalFormContent}
                </div>
              )}

              {error && <ErrorAlert error={error} className="mt-3" />}
            </div>

            <DialogFooter className="mt-4 border-t border-border/60 pt-4 sm:justify-between">
              <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {isEditing && (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive"
                            aria-label={t("delete")}
                            onClick={() => {
                              onDeletingUser(editingUser);
                              onClose();
                            }}
                          >
                            <DeleteIcon className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t("delete")}</TooltipContent>
                      </Tooltip>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        onClick={handleResetUsage}
                      >
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        {t("userDialog.resetUsage")}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        onClick={handleRevokeSubscription}
                      >
                        <KeyIcon className="h-3.5 w-3.5" />
                        {t("userDialog.revokeSubscription")}
                      </Button>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onClose}
                    disabled={disabled}
                  >
                    {t("cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="px-6"
                    disabled={disabled}
                  >
                    {loading && (
                      <svg
                        className="h-3.5 w-3.5 animate-spin"
                        viewBox="0 0 24 24"
                        fill="none"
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
                          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                        />
                      </svg>
                    )}
                    {isEditing ? t("userDialog.editUser") : t("createUser")}
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
};
