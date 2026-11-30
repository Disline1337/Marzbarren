import {
  CheckIcon,
  ChevronDownIcon,
  ClipboardIcon,
  LinkIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
} from "@heroicons/react/24/outline";
import { ReactComponent as AddFileIcon } from "assets/add_file.svg";
import classNames from "classnames";
import { Button } from "components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "components/ui/select";
import {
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
import { resetStrategy, statusColors } from "constants/UserSettings";
import { FilterType, useDashboard } from "contexts/DashboardContext";
import { t } from "i18next";
import { cn } from "lib/utils";
import {
  FC,
  Fragment,
  HTMLAttributes,
  TableHTMLAttributes,
  useEffect,
  useState,
} from "react";
import CopyToClipboard from "react-copy-to-clipboard";
import { useTranslation } from "react-i18next";
import { User } from "types/User";
import { formatBytes } from "utils/formatByte";
import { OnlineBadge } from "./OnlineBadge";
import { OnlineStatus } from "./OnlineStatus";
import { Pagination } from "./Pagination";
import { StatusBadge } from "./StatusBadge";

const iconClass = "h-4 w-4";
const ALL_STATUSES = "__all__";

const Table = ({
  className,
  ...props
}: TableHTMLAttributes<HTMLTableElement>) => (
  <table
    className={cn("w-full caption-bottom text-sm", className)}
    {...props}
  />
);

type UsageSliderProps = {
  used: number;
  total: number | null;
  dataLimitResetStrategy: string | null;
  totalUsedTraffic: number;
  colorScheme?: string;
};

const barColor: Record<string, string> = {
  primary: "bg-primary",
  gray: "bg-slate-400",
  orange: "bg-amber-500",
  purple: "bg-violet-500",
  red: "bg-rose-500",
  green: "bg-emerald-500",
};

const getResetStrategy = (strategy: string): string => {
  for (var i = 0; i < resetStrategy.length; i++) {
    const entry = resetStrategy[i];
    if (entry.value == strategy) {
      return entry.title;
    }
  }
  return "No";
};

const UsageSliderCompact: FC<UsageSliderProps> = (props) => {
  const { used, total } = props;
  const isUnlimited = total === 0 || total === null;
  return (
    <div className="flex flex-row items-center justify-between text-xs font-medium text-muted-foreground tabular-nums">
      <span>
        {formatBytes(used)} /{" "}
        {isUnlimited ? (
          <span className="font-[system-ui]">∞</span>
        ) : (
          formatBytes(total)
        )}
      </span>
    </div>
  );
};

const UsageSlider: FC<UsageSliderProps> = (props) => {
  const { used, total, dataLimitResetStrategy, totalUsedTraffic, colorScheme } =
    props;
  const isUnlimited = total === 0 || total === null;
  const isReached = !isUnlimited && (used / total) * 100 >= 100;
  const pct = isUnlimited ? 100 : Math.min((used / total) * 100, 100);
  return (
    <div className="space-y-1.5">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            isReached
              ? "bg-rose-500"
              : barColor[colorScheme || "primary"] || "bg-primary"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex flex-row items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span className="font-medium text-foreground/85">
          {formatBytes(used)}
          <span className="font-normal text-muted-foreground">
            {" / "}
            {isUnlimited ? (
              <span className="font-[system-ui]">∞</span>
            ) : (
              formatBytes(total) +
              (dataLimitResetStrategy && dataLimitResetStrategy !== "no_reset"
                ? " " +
                  t(
                    "userDialog.resetStrategy" +
                      getResetStrategy(dataLimitResetStrategy)
                  )
                : "")
            )}
          </span>
        </span>
        <span className="text-[11px]">
          {t("usersTable.total")}: {formatBytes(totalUsedTraffic)}
        </span>
      </div>
    </div>
  );
};

export type SortType = {
  sort: string;
  column: string;
};

export const Sort: FC<SortType> = ({ sort, column }) => {
  if (sort.includes(column))
    return (
      <ChevronDownIcon
        className={cn(
          "h-3.5 w-3.5 text-primary transition-transform",
          !sort.startsWith("-") && "rotate-180"
        )}
      />
    );
  return null;
};

function deviceCap(limit?: number | string | null): number | null {
  if (limit === "" || limit === null || limit === undefined) return null;
  const value = Number(limit);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function deviceUsage(
  count?: number | null,
  limit?: number | string | null
): string | null {
  const used = count ?? 0;
  const cap = deviceCap(limit);
  if (!used && cap === null) return null;
  if (cap === 0) return `${used}/∞`;
  if (cap === null) return String(used);
  return `${used}/${cap}`;
}

const DeviceUsage: FC<{ user: User }> = ({ user }) => {
  const label = deviceUsage(user.hwid_device_count, user.hwid_device_limit);
  if (!label) return null;
  const cap = deviceCap(user.hwid_device_limit);
  const full = cap !== null && cap > 0 && (user.hwid_device_count ?? 0) >= cap;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset",
            full
              ? "bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300"
              : "bg-muted text-muted-foreground ring-border/80"
          )}
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t("usersTable.hwidDevices")}</TooltipContent>
    </Tooltip>
  );
};

const StatusFilter = ({
  value,
  onChange,
}: {
  value?: string;
  onChange: (value: string) => void;
}) => {
  const { t } = useTranslation();
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <Select
        value={value || ALL_STATUSES}
        onValueChange={(next) => onChange(next === ALL_STATUSES ? "" : next)}
      >
        <SelectTrigger className="h-7 w-auto min-w-[110px] gap-1.5 rounded-lg border-border/80 bg-card/80 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground shadow-none hover:bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_STATUSES}>{t("usersTable.status")}</SelectItem>
          <SelectItem value="active">{t("status.active")}</SelectItem>
          <SelectItem value="on_hold">{t("status.on_hold")}</SelectItem>
          <SelectItem value="disabled">{t("status.disabled")}</SelectItem>
          <SelectItem value="limited">{t("status.limited")}</SelectItem>
          <SelectItem value="expired">{t("status.expired")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
};

type UsersTableProps = HTMLAttributes<HTMLDivElement>;

export const UsersTable: FC<UsersTableProps> = ({ className, ...props }) => {
  const {
    loading,
    filters,
    users: { users },
    users: totalUsers,
    onEditingUser,
    onFilterChange,
  } = useDashboard();

  const { t } = useTranslation();
  const [selectedRow, setSelectedRow] = useState<number | undefined>(undefined);

  const isFiltered = users.length !== totalUsers.total;

  const handleSort = (column: string) => {
    let newSort = filters.sort;
    if (newSort.includes(column)) {
      if (newSort.startsWith("-")) {
        newSort = "-created_at";
      } else {
        newSort = "-" + column;
      }
    } else {
      newSort = column;
    }
    onFilterChange({
      sort: newSort,
    });
  };
  const handleStatusFilter = (value: string) => {
    onFilterChange({
      status: value.length > 0 ? (value as FilterType["status"]) : undefined,
    });
  };

  const toggleAccordion = (index: number) => {
    setSelectedRow(index === selectedRow ? undefined : index);
  };

  return (
    <div
      id="users-table"
      className={cn(
        "animate-fade-up [animation-delay:220ms] transition-opacity duration-200",
        loading && "opacity-65",
        className
      )}
      {...props}
    >
      <div className="block overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm md:hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead
                className="min-w-[120px] cursor-pointer px-4"
                onClick={handleSort.bind(null, "username")}
              >
                <div className="flex flex-row items-center gap-1.5">
                  <span>{t("users")}</span>
                  <Sort sort={filters.sort} column="username" />
                </div>
              </TableHead>
              <TableHead className="w-[130px] min-w-[50px] px-2">
                <StatusFilter
                  value={filters.status}
                  onChange={handleStatusFilter}
                />
              </TableHead>
              <TableHead
                className="min-w-[100px] cursor-pointer pr-0"
                onClick={handleSort.bind(null, "used_traffic")}
              >
                <div className="flex flex-row items-center gap-1.5">
                  <span>{t("usersTable.dataUsage")}</span>
                  <Sort sort={filters.sort} column="used_traffic" />
                </div>
              </TableHead>
              <TableHead className="w-8 min-w-[32px] p-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users?.map((user, i) => {
              return (
                <Fragment key={user.username}>
                  <TableRow
                    onClick={toggleAccordion.bind(null, i)}
                    className="interactive cursor-pointer"
                  >
                    <TableCell className="min-w-[100px] px-4">
                      <div className="flex-status">
                        <OnlineBadge lastOnline={user.online_at} />
                        <span className="truncate font-medium">
                          {user.username}
                        </span>
                        <DeviceUsage user={user} />
                      </div>
                    </TableCell>
                    <TableCell className="min-w-[50px] px-2">
                      <StatusBadge
                        compact
                        showDetail={false}
                        expiryDate={user.expire}
                        status={user.status}
                      />
                    </TableCell>
                    <TableCell className="min-w-[100px] pr-0">
                      <UsageSliderCompact
                        totalUsedTraffic={user.lifetime_used_traffic}
                        dataLimitResetStrategy={user.data_limit_reset_strategy}
                        used={user.used_traffic}
                        total={user.data_limit}
                        colorScheme={statusColors[user.status].bandWidthColor}
                      />
                    </TableCell>
                    <TableCell className="w-8 min-w-[32px] p-0 pr-2">
                      <ChevronDownIcon
                        className={cn(
                          iconClass,
                          "text-muted-foreground transition-transform duration-200",
                          selectedRow === i && "rotate-180"
                        )}
                      />
                    </TableCell>
                  </TableRow>
                  {selectedRow === i && (
                    <TableRow
                      className="collapsible cursor-pointer bg-muted/35"
                      onClick={toggleAccordion.bind(null, i)}
                    >
                      <TableCell className="p-0" colSpan={4}>
                        <div className="animate-fade-up-sm flex flex-col justify-between gap-4 px-5 py-4">
                          <div className="flex w-full flex-col items-start gap-1.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {t("usersTable.dataUsage")}
                            </p>
                            <div className="w-full min-w-[230px]">
                              <UsageSlider
                                totalUsedTraffic={user.lifetime_used_traffic}
                                dataLimitResetStrategy={
                                  user.data_limit_reset_strategy
                                }
                                used={user.used_traffic}
                                total={user.data_limit}
                                colorScheme={
                                  statusColors[user.status].bandWidthColor
                                }
                              />
                            </div>
                          </div>
                          <div className="flex w-full flex-row items-center justify-between gap-3">
                            <div className="flex flex-col gap-1">
                              <StatusBadge
                                compact
                                expiryDate={user.expire}
                                status={user.status}
                              />
                              <OnlineStatus lastOnline={user.online_at} />
                            </div>
                            <div className="flex flex-row items-center gap-1">
                              <ActionButtons user={user} />
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                    aria-label="Edit user"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEditingUser(user);
                                    }}
                                  >
                                    <PencilIcon className={iconClass} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                  {t("userDialog.editUser")}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {users.length == 0 && (
              <TableRow>
                <TableCell colSpan={4}>
                  <EmptySection isFiltered={isFiltered} />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead
                className="min-w-[180px] cursor-pointer select-none hover:text-foreground"
                onClick={handleSort.bind(null, "username")}
              >
                <div className="flex flex-row items-center gap-1.5">
                  <span>{t("username")}</span>
                  <Sort sort={filters.sort} column="username" />
                </div>
              </TableHead>
              <TableHead className="w-[340px] min-w-[180px]">
                <div className="flex flex-row items-center gap-3">
                  <StatusFilter
                    value={filters.status}
                    onChange={handleStatusFilter}
                  />
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                    onClick={handleSort.bind(null, "expire")}
                  >
                    expire
                    <Sort sort={filters.sort} column="expire" />
                  </button>
                </div>
              </TableHead>
              <TableHead
                className="w-[360px] min-w-[240px] cursor-pointer select-none hover:text-foreground"
                onClick={handleSort.bind(null, "used_traffic")}
              >
                <div className="flex flex-row items-center gap-1.5">
                  <span>{t("usersTable.dataUsage")}</span>
                  <Sort sort={filters.sort} column="used_traffic" />
                </div>
              </TableHead>
              <TableHead className="w-[160px] min-w-[150px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users?.map((user, i) => {
              return (
                <TableRow
                  key={user.username}
                  style={{ animationDelay: `${Math.min(i, 10) * 24}ms` }}
                  className={classNames(
                    "animate-fade-up-sm interactive group cursor-pointer",
                    {
                      "last-row": i === users.length - 1,
                    }
                  )}
                  onClick={() => onEditingUser(user)}
                >
                  <TableCell className="min-w-[180px] py-3.5">
                    <div className="flex items-center gap-3">
                      <OnlineBadge lastOnline={user.online_at} />
                      <div className="flex min-w-0 flex-col">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="truncate text-left font-medium text-foreground transition-colors group-hover:text-primary"
                            onClick={(event) => {
                              event.stopPropagation();
                              onEditingUser(user);
                            }}
                          >
                            {user.username}
                          </button>
                          <DeviceUsage user={user} />
                        </div>
                        <OnlineStatus lastOnline={user.online_at} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="w-[340px] min-w-[180px] py-3.5">
                    <StatusBadge
                      expiryDate={user.expire}
                      status={user.status}
                    />
                  </TableCell>
                  <TableCell className="w-[360px] min-w-[240px] py-3.5">
                    <UsageSlider
                      totalUsedTraffic={user.lifetime_used_traffic}
                      dataLimitResetStrategy={user.data_limit_reset_strategy}
                      used={user.used_traffic}
                      total={user.data_limit}
                      colorScheme={statusColors[user.status].bandWidthColor}
                    />
                  </TableCell>
                  <TableCell className="w-[160px] min-w-[150px] py-3.5">
                    <ActionButtons user={user} />
                  </TableCell>
                </TableRow>
              );
            })}
            {users.length == 0 && (
              <TableRow>
                <TableCell colSpan={4}>
                  <EmptySection isFiltered={isFiltered} />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Pagination />
    </div>
  );
};

type ActionButtonsProps = {
  user: User;
};

const ActionButtons: FC<ActionButtonsProps> = ({ user }) => {
  const { setQRCode, setSubLink } = useDashboard();

  const proxyLinks = user.links.join("\r\n");

  const [copied, setCopied] = useState([-1, false]);
  useEffect(() => {
    if (copied[1]) {
      const timer = setTimeout(() => {
        setCopied([-1, false]);
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [copied]);
  return (
    <div
      className="flex flex-row items-center justify-end gap-0.5 opacity-80 transition-opacity duration-150 group-hover:opacity-100"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <CopyToClipboard
        text={
          user.subscription_url.startsWith("/")
            ? window.location.origin + user.subscription_url
            : user.subscription_url
        }
        onCopy={() => {
          setCopied([0, true]);
        }}
      >
        <div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                aria-label="copy subscription link"
              >
                {copied[0] == 0 && copied[1] ? (
                  <CheckIcon className={cn(iconClass, "animate-pop-in text-emerald-500")} />
                ) : (
                  <LinkIcon className={iconClass} />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {copied[0] == 0 && copied[1]
                ? t("usersTable.copied")
                : t("usersTable.copyLink")}
            </TooltipContent>
          </Tooltip>
        </div>
      </CopyToClipboard>
      <CopyToClipboard
        text={proxyLinks}
        onCopy={() => {
          setCopied([1, true]);
        }}
      >
        <div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                aria-label="copy configs"
              >
                {copied[0] == 1 && copied[1] ? (
                  <CheckIcon className={cn(iconClass, "animate-pop-in text-emerald-500")} />
                ) : (
                  <ClipboardIcon className={iconClass} />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {copied[0] == 1 && copied[1]
                ? t("usersTable.copied")
                : t("usersTable.copyConfigs")}
            </TooltipContent>
          </Tooltip>
        </div>
      </CopyToClipboard>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
            aria-label="qr code"
            onClick={() => {
              setQRCode(user.links);
              setSubLink(user.subscription_url);
            }}
          >
            <QrCodeIcon className={iconClass} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>QR Code</TooltipContent>
      </Tooltip>
    </div>
  );
};

type EmptySectionProps = {
  isFiltered: boolean;
};

const EmptySection: FC<EmptySectionProps> = ({ isFiltered }) => {
  const { onCreateUser } = useDashboard();
  return (
    <div className="flex w-full flex-col items-center gap-4 px-5 py-12">
      <AddFileIcon className="max-h-[160px] max-w-[160px] opacity-80" />
      <p className="text-sm font-medium text-muted-foreground">
        {isFiltered ? t("usersTable.noUserMatched") : t("usersTable.noUser")}
      </p>
      {!isFiltered && (
        <Button size="sm" onClick={() => onCreateUser(true)}>
          <PlusIcon className="h-4 w-4 stroke-2" />
          {t("createUser")}
        </Button>
      )}
    </div>
  );
};
