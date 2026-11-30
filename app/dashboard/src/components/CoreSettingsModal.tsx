import {
  ArrowPathIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  Bars3BottomLeftIcon,
  CodeBracketIcon,
  Cog6ToothIcon,
  CommandLineIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { joinPaths } from "@remix-run/router";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "components/ui/tooltip";
import { useCoreSettings } from "contexts/CoreSettingsContext";
import { useDashboard } from "contexts/DashboardContext";
import { useNodesQuery } from "contexts/NodesContext";
import { cn } from "lib/utils";
import debounce from "lodash.debounce";
import { ComponentProps, FC, useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useMutation } from "react-query";
import { ReadyState } from "react-use-websocket";
import { useWebSocket } from "react-use-websocket/dist/lib/use-websocket";
import { toast } from "sonner";
import { getAuthToken } from "utils/authStorage";
import { Icon } from "./Icon";
import { JsonEditor, JsonEditorHandle } from "./JsonEditor";

export const MAX_NUMBER_OF_LOGS = 500;

export const ReloadIcon = ({
  className,
  ...props
}: ComponentProps<typeof ArrowPathIcon>) => (
  <ArrowPathIcon className={cn("h-4 w-4", className)} {...props} />
);

export const FullScreenIcon = ({
  className,
  ...props
}: ComponentProps<typeof ArrowsPointingOutIcon>) => (
  <ArrowsPointingOutIcon className={cn("h-4 w-4", className)} {...props} />
);

export const ExitFullScreenIcon = ({
  className,
  ...props
}: ComponentProps<typeof ArrowsPointingInIcon>) => (
  <ArrowsPointingInIcon className={cn("h-3 w-3", className)} {...props} />
);

export const FormatIcon = ({
  className,
  ...props
}: ComponentProps<typeof Bars3BottomLeftIcon>) => (
  <Bars3BottomLeftIcon className={cn("h-4 w-4", className)} {...props} />
);

const Spinner = ({ className }: { className?: string }) => (
  <svg
    className={cn("h-4 w-4 animate-spin", className)}
    viewBox="0 0 24 24"
    fill="none"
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
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
    />
  </svg>
);

const getStatus = (status: string) => {
  return {
    [ReadyState.CONNECTING]: "connecting",
    [ReadyState.OPEN]: "connected",
    [ReadyState.CLOSING]: "closed",
    [ReadyState.CLOSED]: "closed",
    [ReadyState.UNINSTANTIATED]: "closed",
  }[status];
};

const getWebsocketUrl = (nodeID: string) => {
  try {
    let baseURL = new URL(
      import.meta.env.VITE_BASE_API.startsWith("/")
        ? window.location.origin + import.meta.env.VITE_BASE_API
        : import.meta.env.VITE_BASE_API
    );

    return (
      (baseURL.protocol === "https:" ? "wss://" : "ws://") +
      joinPaths([
        baseURL.host + baseURL.pathname,
        !nodeID ? "/core/logs" : `/node/${nodeID}/logs`,
      ]) +
      "?interval=1&token=" +
      getAuthToken()
    );
  } catch (e) {
    console.error("Unable to generate websocket url");
    console.error(e);
    return null;
  }
};

let logsTmp: string[] = [];
function toJsonText(config: unknown): string {
  if (typeof config === "string") {
    return config.trim() ? config : "{\n}";
  }
  return JSON.stringify(config ?? {}, null, 4);
}

const CoreSettingModalContent: FC = () => {
  const { data: nodes } = useNodesQuery();
  const disabled = false;
  const [selectedNode, setNode] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"config" | "logs">("config");

  const handleLog = (id: string) => {
    if (id === selectedNode) return;
    logsTmp = [];
    if (id === "host") {
      setNode("");
      setLogs([]);
    } else {
      setNode(id);
      setLogs([]);
    }
  };

  const clearLogs = () => {
    logsTmp = [];
    setLogs([]);
  };

  const { isEditingCore } = useDashboard();
  const {
    fetchCoreSettings,
    updateConfig,
    isLoading,
    config,
    isPostLoading,
    version,
    restartCore,
  } = useCoreSettings();
  const logsDiv = useRef<HTMLDivElement | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const { t } = useTranslation();
  const form = useForm({
    defaultValues: { config: toJsonText(config) },
  });

  useEffect(() => {
    form.setValue("config", toJsonText(config));
  }, [config]);

  useEffect(() => {
    if (isEditingCore) fetchCoreSettings();
  }, [isEditingCore]);

  const scrollShouldStayOnEnd = useRef(true);
  const updateLogs = useCallback(
    debounce((nextLogs: string[]) => {
      const isScrollOnEnd =
        !logsDiv.current ||
        Math.abs(
          (logsDiv.current.scrollTop || 0) -
            (logsDiv.current.scrollHeight || 0) +
            (logsDiv.current.offsetHeight || 0)
        ) < 24;
      scrollShouldStayOnEnd.current = isScrollOnEnd;
      setLogs(nextLogs);
    }, 200),
    []
  );

  const { readyState } = useWebSocket(getWebsocketUrl(selectedNode), {
    onMessage: (e: MessageEvent) => {
      logsTmp.push(e.data);
      if (logsTmp.length > MAX_NUMBER_OF_LOGS)
        logsTmp = logsTmp.slice(logsTmp.length - MAX_NUMBER_OF_LOGS);
      updateLogs([...logsTmp]);
    },
    shouldReconnect: () => true,
    reconnectAttempts: 10,
    reconnectInterval: 1000,
  });

  useEffect(() => {
    if (activeTab === "logs" && logsDiv.current && scrollShouldStayOnEnd.current) {
      logsDiv.current.scrollTop = logsDiv.current.scrollHeight;
    }
  }, [logs, activeTab]);

  useEffect(() => {
    if (activeTab === "config") {
      requestAnimationFrame(() => jsonEditorApiRef.current?.layout());
    }
  }, [activeTab]);

  useEffect(() => {
    return () => {
      logsTmp = [];
    };
  }, []);

  const status = getStatus(readyState.toString());
  const statusDotClass =
    status === "connected"
      ? "bg-emerald-500"
      : status === "connecting"
        ? "bg-amber-500 animate-pulse"
        : "bg-muted-foreground/50";

  const { mutate: handleRestartCore, isLoading: isRestarting } =
    useMutation(restartCore);

  const jsonEditorApiRef = useRef<JsonEditorHandle>(null);
  const handleOnSave = async () => {
    const text = form.getValues("config");
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text);
    } catch {
      toast.error(t("core.invalidJson"), { duration: 3000 });
      return;
    }
    await jsonEditorApiRef.current?.format();
    const formatted = form.getValues("config");
    const body =
      formatted !== text
        ? (JSON.parse(formatted) as Record<string, unknown>)
        : parsed;
    updateConfig(body)
      .then(() => {
        toast.success(t("core.successMessage"), { duration: 3000 });
      })
      .catch((e) => {
        let message = t("core.generalErrorMessage");
        if (typeof e.response._data.detail === "object")
          message =
            e.response._data.detail[Object.keys(e.response._data.detail)[0]];
        if (typeof e.response._data.detail === "string")
          message = e.response._data.detail;

        toast.error(message, { duration: 3000 });
      });
  };
  const editorRef = useRef<HTMLDivElement>(null);
  const [isFullScreen, setFullScreen] = useState(false);
  const handleFullScreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
      setFullScreen(false);
    } else {
      editorRef.current?.requestFullscreen();
      setFullScreen(true);
    }
  };
  return (
    <form onSubmit={form.handleSubmit(handleOnSave)}>
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "config" | "logs")}
        className="w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <TabsList className="grid w-full max-w-[320px] grid-cols-2">
            <TabsTrigger value="config" className="gap-1.5">
              <CodeBracketIcon className="h-4 w-4" />
              <span>{t("core.configuration")}</span>
              {isLoading && <Spinner className="h-3.5 w-3.5" />}
            </TabsTrigger>
            <TabsTrigger value="logs" className="gap-1.5">
              <CommandLineIcon className="h-4 w-4" />
              <span>{t("core.logs")}</span>
              <span className={cn("h-2 w-2 rounded-full", statusDotClass)} />
            </TabsTrigger>
          </TabsList>

          {version && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="secondary" className="font-mono text-xs lowercase">
                  Xray v{version}
                </Badge>
              </TooltipTrigger>
              <TooltipContent>Xray Version</TooltipContent>
            </Tooltip>
          )}
        </div>

        <TabsContent
          value="config"
          forceMount
          className="mt-0 data-[state=inactive]:hidden"
        >
          <div
            className="relative h-[520px] max-h-[62vh] min-h-[360px] overflow-hidden rounded-xl border border-border/80 [&:fullscreen]:h-full [&:fullscreen]:max-h-none [&:fullscreen]:min-h-full [&:fullscreen]:rounded-none [&:fullscreen]:border-0"
            ref={editorRef}
          >
            <Controller
              control={form.control}
              name="config"
              render={({ field }) => (
                <JsonEditor
                  ref={jsonEditorApiRef}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <div className="absolute right-4 top-2.5 z-10 flex items-center gap-1 rounded-lg border border-border/80 bg-card/90 p-0.5 shadow-sm backdrop-blur-sm">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t("core.format")}
                    className="h-7 w-7 rounded-md"
                    onClick={() => jsonEditorApiRef.current?.format()}
                  >
                    <FormatIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("core.format")}</TooltipContent>
              </Tooltip>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="full screen"
                className="h-7 w-7 rounded-md"
                onClick={handleFullScreen}
              >
                {!isFullScreen ? <FullScreenIcon /> : <ExitFullScreenIcon />}
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="logs" className="mt-0">
          <div className="flex h-[520px] max-h-[62vh] min-h-[360px] flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {nodes?.[0] && (
                  <Select
                    value={selectedNode || "host"}
                    disabled={disabled}
                    onValueChange={(value) => handleLog(value)}
                  >
                    <SelectTrigger className="h-8 w-auto min-w-[140px] rounded-lg text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="host">Master</SelectItem>
                      {nodes &&
                        nodes.map((s) => (
                          <SelectItem key={s.address} value={String(s.id)}>
                            {t(s.name)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  <span className={cn("h-2 w-2 rounded-full", statusDotClass)} />
                  {t(`core.socket.${status}`)}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={clearLogs}
                disabled={logs.length === 0}
              >
                <TrashIcon className="h-3.5 w-3.5" />
                {t("core.clearLogs")}
              </Button>
            </div>

            <div
              className="flex-1 overflow-y-auto rounded-xl border border-border/80 bg-muted/40 p-3.5 font-mono text-xs leading-relaxed dark:bg-[#0b0e14]"
              ref={logsDiv}
            >
              {logs.length === 0 ? (
                <p className="text-muted-foreground/70">
                  {t(`core.socket.${status}`)}...
                </p>
              ) : (
                logs.map((message, i) => (
                  <p
                    className="whitespace-pre-wrap break-all text-foreground/85"
                    key={i}
                  >
                    {message}
                  </p>
                ))
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <DialogFooter className="mt-4 sm:justify-between">
        <div className="flex flex-row items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => handleRestartCore()}
            disabled={isRestarting}
          >
            <ReloadIcon
              className={classNames({
                "animate-spin": isRestarting,
              })}
            />
            {t(isRestarting ? "core.restarting" : "core.restartCore")}
          </Button>
        </div>
        <Button
          size="sm"
          className="px-5"
          type="submit"
          disabled={isLoading || isPostLoading}
        >
          {isPostLoading && <Spinner />}
          {t("core.save")}
        </Button>
      </DialogFooter>
    </form>
  );
};
export const CoreSettingsModal: FC = () => {
  const { isEditingCore } = useDashboard();
  const onClose = useDashboard.setState.bind(null, { isEditingCore: false });
  const { t } = useTranslation();

  return (
    <Dialog
      open={isEditingCore}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-4xl overflow-visible overflow-y-visible">
        <DialogHeader>
          <DialogTitle className="flex flex-row items-center gap-2 text-lg font-semibold">
            <Icon color="primary">
              <Cog6ToothIcon className="h-5 w-5 text-white" />
            </Icon>
            {t("core.title")}
          </DialogTitle>
        </DialogHeader>
        <CoreSettingModalContent />
      </DialogContent>
    </Dialog>
  );
};
