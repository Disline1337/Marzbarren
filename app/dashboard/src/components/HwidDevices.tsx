import {
  ArrowPathIcon,
  DevicePhoneMobileIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { Input } from "components/Input";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "components/ui/alert-dialog";
import { Badge } from "components/ui/badge";
import { Button } from "components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "components/ui/tooltip";
import { cn } from "lib/utils";
import { FC, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "react-query";
import { fetch } from "service/http";
import { toast } from "sonner";
import { HwidDevice } from "types/User";

function deviceUsage(
  count?: number | null,
  limit?: number | string | null
): string {
  const used = count ?? 0;
  const value =
    limit === "" || limit === null || limit === undefined
      ? null
      : Number(limit);
  const cap = Number.isInteger(value) && (value ?? -1) >= 0 ? value : null;
  if (cap === 0) return `${used}/∞`;
  if (cap === null) return String(used);
  return `${used}/${cap}`;
}

type HwidDevicesProps = {
  username: string;
  disabled?: boolean;
  limit?: number | string | null;
};

const emptyDevice = {
  hwid: "",
  platform: "",
  os_version: "",
  device_model: "",
};

export const HwidDevices: FC<HwidDevicesProps> = ({
  username,
  disabled,
  limit,
}) => {
  const { t, i18n } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyDevice);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<HwidDevice | "all" | null>(null);
  const path = `/user/${encodeURIComponent(username)}/hwid/devices`;
  const { data, isLoading, isFetching, isError, refetch } = useQuery(
    ["hwid-devices", username],
    () => fetch<{ total: number; devices: HwidDevice[] }>(path),
    { retry: false }
  );
  const devices = data?.devices || [];
  const locked = busy || disabled;
  const validHwid = /^[a-zA-Z0-9=-]{10,64}$/.test(draft.hwid.trim());

  const date = (value?: string | null) => {
    if (!value) return "—";
    const parsed = new Date(
      /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`
    );
    return Number.isNaN(parsed.getTime())
      ? "—"
      : parsed.toLocaleString(i18n.language);
  };

  const notify = (key: string, status: "success" | "error") => {
    const message = t(`userDialog.${key}`);
    if (status === "success") toast.success(message, { duration: 3000 });
    else toast.error(message, { duration: 3000 });
  };

  const add = async () => {
    setSubmitted(true);
    if (!validHwid || locked) return;
    setBusy(true);
    try {
      await fetch(path, {
        method: "POST",
        body: Object.fromEntries(
          Object.entries(draft).map(([key, value]) => [
            key,
            value.trim() || null,
          ])
        ),
      });
      setDraft(emptyDevice);
      setAdding(false);
      setSubmitted(false);
      notify("hwidDeviceAdded", "success");
      await refetch();
    } catch (error: unknown) {
      const record = error && typeof error === "object" ? error : undefined;
      const response =
        record &&
        "response" in record &&
        record.response &&
        typeof record.response === "object"
          ? record.response
          : undefined;
      const status =
        record && "status" in record && typeof record.status === "number"
          ? record.status
          : record &&
              "statusCode" in record &&
              typeof record.statusCode === "number"
            ? record.statusCode
            : response &&
                "status" in response &&
                typeof response.status === "number"
              ? response.status
              : undefined;
      notify(status === 409 ? "hwidDuplicate" : "hwidAddError", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!target || locked) return;
    setBusy(true);
    try {
      await fetch(
        target === "all" ? path : `${path}/${encodeURIComponent(target.hwid)}`,
        { method: "DELETE" }
      );
      notify(
        target === "all" ? "hwidAllDeleted" : "hwidDeviceDeleted",
        "success"
      );
      setTarget(null);
      await refetch();
    } catch {
      notify("hwidDeleteError", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-3.5 pb-1">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/50 p-3.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold">
              {t("userDialog.hwidDevices")}
            </p>
            <Badge
              variant="secondary"
              className="font-mono text-[11px] tabular-nums"
            >
              {deviceUsage(data?.total, limit)}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("userDialog.hwidImmediateHelp")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-8 w-8"
                aria-label={t("userDialog.hwidRefresh")}
                disabled={locked || isFetching}
                onClick={() => refetch()}
              >
                <ArrowPathIcon
                  className={cn("h-4 w-4", isFetching && "animate-spin")}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("userDialog.hwidRefresh")}</TooltipContent>
          </Tooltip>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1.5 text-xs"
            disabled={locked || adding}
            onClick={() => setAdding(true)}
          >
            <PlusIcon className="h-3.5 w-3.5" />
            {t("userDialog.hwidAdd")}
          </Button>

          {devices.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={locked}
              onClick={() => setTarget("all")}
            >
              <TrashIcon className="h-3.5 w-3.5" />
              {t("userDialog.hwidDeleteAll")}
            </Button>
          )}
        </div>
      </div>

      {isError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          {t("userDialog.hwidLoadError")}
        </div>
      )}

      {adding && (
        <div
          className="flex flex-col gap-3 rounded-xl border border-border/80 bg-muted/25 p-4"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              void add();
            }
          }}
        >
          <Input
            id="hwid-new-id"
            className="h-9 font-mono text-xs"
            label={t("userDialog.hwid")}
            value={draft.hwid}
            maxLength={64}
            disabled={locked}
            error={
              submitted && !validHwid ? t("userDialog.hwidInvalid") : undefined
            }
            onChange={(event) =>
              setDraft({ ...draft, hwid: event.target.value })
            }
          />
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {(["platform", "os_version", "device_model"] as const).map(
              (key) => (
                <Input
                  key={key}
                  id={`hwid-new-${key}`}
                  className="h-9 text-xs"
                  label={t(
                    `userDialog.${
                      {
                        platform: "hwidPlatform",
                        os_version: "hwidOsVersion",
                        device_model: "hwidModel",
                      }[key]
                    }`
                  )}
                  value={draft[key]}
                  maxLength={key === "device_model" ? 128 : 64}
                  disabled={locked}
                  onChange={(event) =>
                    setDraft({ ...draft, [key]: event.target.value })
                  }
                />
              )
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-muted-foreground">
              {t("userDialog.hwidManualHelp")}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={locked}
                onClick={() => {
                  setAdding(false);
                  setDraft(emptyDevice);
                  setSubmitted(false);
                }}
              >
                {t("cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={disabled || busy}
                onClick={add}
              >
                {busy && (
                  <svg
                    className="h-3 w-3 animate-spin"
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
                      fill="none"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                )}
                {t("userDialog.hwidAdd")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-10 text-muted-foreground">
          <svg
            className="h-5 w-5 animate-spin"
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
              fill="none"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
            />
          </svg>
        </div>
      ) : !isError && devices.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/15 py-10 text-center">
          <DevicePhoneMobileIcon className="h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            {t("userDialog.hwidNoDevices")}
          </p>
        </div>
      ) : (
        devices.length > 0 && (
          <div className="max-h-[340px] overflow-auto rounded-xl border border-border/80 bg-card/50">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/35 hover:bg-muted/35">
                  <TableHead className="text-xs">
                    {t("userDialog.hwid")}
                  </TableHead>
                  <TableHead className="text-xs">
                    {t("userDialog.hwidPlatform")}
                  </TableHead>
                  <TableHead className="text-xs">
                    {t("userDialog.hwidLastSeen")}
                  </TableHead>
                  <TableHead className="w-12 text-right">
                    <span className="sr-only">{t("delete")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {devices.map((device) => (
                  <TableRow key={device.hwid}>
                    <TableCell>
                      <p className="max-w-[220px] select-all break-all font-mono text-xs">
                        {device.hwid}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {device.request_ip || "—"}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <p className="font-medium">
                        {[device.platform, device.os_version]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </p>
                      <p className="text-muted-foreground">
                        {device.device_model || "—"}
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {date(device.updated_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label={t("delete")}
                            disabled={locked}
                            onClick={() => setTarget(device)}
                          >
                            <TrashIcon className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t("delete")}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      )}

      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setTarget(null);
        }}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(target === "all" ? "userDialog.hwidDeleteAll" : "delete")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                target === "all"
                  ? "userDialog.hwidConfirmAll"
                  : "userDialog.hwidConfirmDelete"
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {target && target !== "all" && (
            <p className="rounded-lg bg-muted/50 px-3 py-2 break-all font-mono text-xs">
              {target.hwid}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {t("userDialog.hwidDeleteHelp")}
          </p>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setTarget(null)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={disabled || busy}
              onClick={remove}
            >
              {busy && (
                <svg
                  className="h-3 w-3 animate-spin"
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
                    fill="none"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
              )}
              {t("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
