import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChartBarIcon,
  ChartPieIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { Card } from "components/ui/card";
import { Skeleton } from "components/ui/skeleton";
import { useDashboard } from "contexts/DashboardContext";
import { cn } from "lib/utils";
import {
  FC,
  HTMLAttributes,
  PropsWithChildren,
  ReactElement,
  ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "react-query";
import { fetch } from "service/http";
import { formatBytes, numberWithCommas } from "utils/formatByte";

type StatisticCardProps = {
  title: string;
  content: ReactNode;
  subtext?: ReactNode;
  icon: ReactElement;
  accentClass: string;
  progress?: number;
  progressClass?: string;
  delayMs?: number;
};

const StatisticCard: FC<PropsWithChildren<StatisticCardProps>> = ({
  title,
  content,
  subtext,
  icon,
  accentClass,
  progress,
  progressClass = "bg-primary",
  delayMs = 0,
}) => {
  return (
    <Card
      style={{ animationDelay: `${delayMs}ms` }}
      className="animate-fade-up group relative flex w-full min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {title}
          </p>
          <div className="mt-2 tabular-nums text-2xl font-semibold tracking-tight sm:text-3xl">
            {content ?? <Skeleton className="h-8 w-28" />}
          </div>
        </div>
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 transition-transform duration-200 group-hover:scale-105",
            accentClass
          )}
        >
          {icon}
        </div>
      </div>

      {(progress !== undefined || subtext) && (
        <div className="space-y-1.5">
          {progress !== undefined && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-700 ease-out",
                  progressClass
                )}
                style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }}
              />
            </div>
          )}
          {subtext && (
            <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              {subtext}
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

export const StatisticsQueryKey = "statistics-query-key";

export const Statistics: FC<HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => {
  const { version } = useDashboard();
  const { data: systemData } = useQuery({
    queryKey: StatisticsQueryKey,
    queryFn: () => fetch("/system"),
    refetchInterval: 5000,
    onSuccess: ({ version: currentVersion }) => {
      if (version !== currentVersion)
        useDashboard.setState({ version: currentVersion });
    },
  });
  const { t } = useTranslation();

  const activePct =
    systemData && systemData.total_user > 0
      ? (systemData.users_active / systemData.total_user) * 100
      : 0;
  const memPct =
    systemData && systemData.mem_total > 0
      ? (systemData.mem_used / systemData.mem_total) * 100
      : 0;
  const memBarClass =
    memPct >= 90
      ? "bg-rose-500"
      : memPct >= 75
        ? "bg-amber-500"
        : "bg-emerald-500";
  const memAccentClass =
    memPct >= 90
      ? "bg-rose-500/10 text-rose-600 ring-rose-500/20 dark:text-rose-400"
      : memPct >= 75
        ? "bg-amber-500/10 text-amber-600 ring-amber-500/20 dark:text-amber-400"
        : "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400";

  return (
    <div
      className={cn("grid grid-cols-1 gap-4 md:grid-cols-3", className)}
      {...props}
    >
      <StatisticCard
        title={t("activeUsers")}
        delayMs={40}
        accentClass="bg-blue-500/10 text-blue-600 ring-blue-500/20 dark:text-blue-400"
        progress={systemData ? activePct : undefined}
        progressClass="bg-blue-500"
        content={
          systemData ? (
            <div className="flex items-baseline gap-1.5">
              <span>{numberWithCommas(systemData.users_active)}</span>
              <span className="text-base font-normal text-muted-foreground">
                / {numberWithCommas(systemData.total_user)}
              </span>
            </div>
          ) : null
        }
        subtext={
          systemData && (
            <>
              <span>{Math.round(activePct)}%</span>
              <span>
                {numberWithCommas(systemData.total_user)} {t("usersTable.total")}
              </span>
            </>
          )
        }
        icon={<UsersIcon className="h-5 w-5" />}
      />

      <StatisticCard
        title={t("dataUsage")}
        delayMs={100}
        accentClass="bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-400"
        content={
          systemData
            ? formatBytes(
                systemData.incoming_bandwidth + systemData.outgoing_bandwidth
              )
            : null
        }
        subtext={
          systemData && (
            <>
              <span className="inline-flex items-center gap-1">
                <ArrowDownIcon className="h-3.5 w-3.5 text-emerald-500" />
                {formatBytes(systemData.incoming_bandwidth)}
              </span>
              <span className="inline-flex items-center gap-1">
                <ArrowUpIcon className="h-3.5 w-3.5 text-blue-500" />
                {formatBytes(systemData.outgoing_bandwidth)}
              </span>
            </>
          )
        }
        icon={<ChartBarIcon className="h-5 w-5" />}
      />

      <StatisticCard
        title={t("memoryUsage")}
        delayMs={160}
        accentClass={memAccentClass}
        progress={systemData ? memPct : undefined}
        progressClass={memBarClass}
        content={
          systemData ? (
            <div className="flex items-baseline gap-1.5">
              <span>{formatBytes(systemData.mem_used, 1, true)[0]}</span>
              <span className="text-base font-normal text-muted-foreground">
                {formatBytes(systemData.mem_used, 1, true)[1]} /{" "}
                {formatBytes(systemData.mem_total, 1)}
              </span>
            </div>
          ) : null
        }
        subtext={
          systemData && (
            <>
              <span>{Math.round(memPct)}%</span>
              <span>{formatBytes(systemData.mem_total, 1)}</span>
            </>
          )
        }
        icon={<ChartPieIcon className="h-5 w-5" />}
      />
    </div>
  );
};
