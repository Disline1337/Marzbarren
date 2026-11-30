import { statusColors } from "constants/UserSettings";
import { cn } from "lib/utils";
import { FC } from "react";
import { useTranslation } from "react-i18next";
import { Status as UserStatusType } from "types/User";
import { relativeExpiryDate } from "utils/dateFormatter";

type UserStatusProps = {
  expiryDate?: number | null;
  status: UserStatusType;
  compact?: boolean;
  showDetail?: boolean;
  extraText?: string | null;
};

const statusBadgeClass: Record<string, string> = {
  green:
    "bg-emerald-500/10 text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30",
  gray:
    "bg-slate-500/10 text-slate-700 ring-1 ring-inset ring-slate-500/20 dark:bg-slate-400/15 dark:text-slate-300 dark:ring-slate-400/25",
  orange:
    "bg-amber-500/10 text-amber-700 ring-1 ring-inset ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30",
  purple:
    "bg-violet-500/10 text-violet-700 ring-1 ring-inset ring-violet-500/25 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30",
  red:
    "bg-rose-500/10 text-rose-700 ring-1 ring-inset ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30",
  primary:
    "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
};

export const StatusBadge: FC<UserStatusProps> = ({
  expiryDate,
  status: userStatus,
  compact = false,
  showDetail = true,
  extraText,
}) => {
  const { t } = useTranslation();
  const dateInfo = relativeExpiryDate(expiryDate);
  const Icon = statusColors[userStatus].icon;
  const color = statusColors[userStatus].statusColor;
  return (
    <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span
        className={cn(
          "inline-flex items-center rounded-full font-medium",
          compact ? "gap-1 px-2 py-0.5" : "gap-1.5 px-2.5 py-0.5",
          statusBadgeClass[color] || statusBadgeClass.gray
        )}
      >
        <Icon className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
        {showDetail && (
          <span
            className={cn(
              "capitalize",
              compact ? "text-[11px] leading-4" : "text-xs leading-5"
            )}
          >
            {userStatus && t(`status.${userStatus}`)}
            {extraText && `: ${extraText}`}
          </span>
        )}
      </span>
      {showDetail && expiryDate && (
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {t(dateInfo.status, { time: dateInfo.time })}
        </span>
      )}
    </div>
  );
};
