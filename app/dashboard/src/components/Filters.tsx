import {
  ArrowPathIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import classNames from "classnames";
import { Button } from "components/ui/button";
import { Input } from "components/ui/input";
import { useDashboard } from "contexts/DashboardContext";
import { cn } from "lib/utils";
import debounce from "lodash.debounce";
import React, { FC, HTMLAttributes, useState } from "react";
import { useTranslation } from "react-i18next";

export const ReloadIcon = ({
  className,
  ...props
}: React.ComponentProps<typeof ArrowPathIcon>) => (
  <ArrowPathIcon className={cn("h-4 w-4", className)} {...props} />
);

export type FilterProps = HTMLAttributes<HTMLDivElement>;
const setSearchField = debounce((search: string) => {
  useDashboard.getState().onFilterChange({
    ...useDashboard.getState().filters,
    offset: 0,
    search,
  });
}, 300);

export const Filters: FC<FilterProps> = ({ className, ...props }) => {
  const { loading, filters, onFilterChange, refetchUsers, onCreateUser } =
    useDashboard();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setSearchField(e.target.value);
  };
  const clear = () => {
    setSearch("");
    onFilterChange({
      ...filters,
      offset: 0,
      search: "",
    });
  };
  return (
    <div
      id="filters"
      className={cn(
        "animate-fade-up sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-background/85 px-4 py-3.5 backdrop-blur-md [animation-delay:180ms] sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:-mx-8 lg:px-8",
        className
      )}
      {...props}
    >
      <div className="relative w-full sm:max-w-sm">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="h-10 rounded-xl bg-card pl-10 pr-10 shadow-sm"
          placeholder={t("search")}
          value={search}
          onChange={onChange}
        />
        <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {loading && (
            <svg
              className="h-3.5 w-3.5 animate-spin text-muted-foreground"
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
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
          )}
          {filters.search && filters.search.length > 0 && (
            <Button
              onClick={clear}
              aria-label="clear"
              size="icon"
              variant="ghost"
              className="animate-pop-in h-6 w-6 rounded-md text-muted-foreground hover:text-foreground"
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          aria-label="refresh users"
          disabled={loading}
          onClick={refetchUsers}
          size="icon"
          variant="outline"
          className="h-10 w-10 rounded-xl"
        >
          <ReloadIcon
            className={classNames({
              "animate-spin": loading,
            })}
          />
        </Button>
        <Button
          onClick={() => onCreateUser(true)}
          className="h-10 rounded-xl px-4"
        >
          <PlusIcon className="h-4 w-4 stroke-2" />
          {t("createUser")}
        </Button>
      </div>
    </div>
  );
};
