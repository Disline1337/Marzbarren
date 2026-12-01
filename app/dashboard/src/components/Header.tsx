import {
  AdjustmentsHorizontalIcon,
  ArrowLeftOnRectangleIcon,
  Bars3Icon,
  ChartPieIcon,
  Cog6ToothIcon,
  DocumentMinusIcon,
  HeartIcon,
  LinkIcon,
  MapIcon,
  MoonIcon,
  SquaresPlusIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { ReactComponent as Logo } from "assets/logo.svg";
import { Button } from "components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "components/ui/tooltip";
import { useDashboard } from "contexts/DashboardContext";
import useGetUser from "hooks/useGetUser";
import { useTheme } from "next-themes";
import { FC, ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { updateThemeColor } from "utils/themeColor";
import { CreditsModal } from "./CreditsModal";
import { Language } from "./Language";

type HeaderProps = {
  actions?: ReactNode;
};

export const Header: FC<HeaderProps> = () => {
  const { userData, getUserIsSuccess, getUserIsPending } = useGetUser();

  const isSudo = () => {
    if (!getUserIsPending && getUserIsSuccess) {
      return userData.is_sudo;
    }
    return false;
  };

  const {
    version,
    onEditingHosts,
    onResetAllUsage,
    onEditingNodes,
    onShowingNodesUsage,
  } = useDashboard();
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const colorMode = theme === "dark" ? "dark" : "light";
  const [isCreditsOpen, setCreditsOpen] = useState(false);

  return (
    <header className="animate-fade-up flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
          <Logo className="h-6 w-6" style={{ strokeWidth: "10px" }} />
        </div>
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {t("users")}
            </h1>
            {version && (
              <span className="hidden rounded-full border border-border/80 bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                v{version}
              </span>
            )}
          </div>
          {getUserIsSuccess && userData?.username && (
            <span className="text-xs text-muted-foreground">
              {userData.username}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isSudo() && (
          <div className="hidden items-center gap-1 rounded-xl border border-border/80 bg-card p-1 shadow-sm md:flex">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label={t("header.hostSettings")}
                  onClick={onEditingHosts.bind(null, true)}
                >
                  <LinkIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("header.hostSettings")}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label={t("header.clientRouting")}
                  onClick={() => {
                    useDashboard.setState({ isEditingClientRouting: true });
                  }}
                >
                  <MapIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("header.clientRouting")}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label={t("header.nodeSettings")}
                  onClick={onEditingNodes.bind(null, true)}
                >
                  <SquaresPlusIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("header.nodeSettings")}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label={t("header.nodesUsage")}
                  onClick={onShowingNodesUsage.bind(null, true)}
                >
                  <ChartPieIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("header.nodesUsage")}</TooltipContent>
            </Tooltip>

            <div className="mx-0.5 h-4 w-px bg-border" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label={t("header.panelSettings")}
                  onClick={() => {
                    useDashboard.setState({ isEditingPanelSettings: true });
                  }}
                >
                  <AdjustmentsHorizontalIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("header.panelSettings")}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label="core settings"
                  onClick={() => {
                    useDashboard.setState({ isEditingCore: true });
                  }}
                >
                  <Cog6ToothIcon className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("core.title")}</TooltipContent>
            </Tooltip>
          </div>
        )}

        {isSudo() && (
          <Button
            size="icon"
            variant="outline"
            className="md:hidden"
            aria-label="core settings"
            onClick={() => {
              useDashboard.setState({ isEditingCore: true });
            }}
          >
            <Cog6ToothIcon className="h-4 w-4" />
          </Button>
        )}

        <Language />

        <Button
          size="icon"
          variant="outline"
          aria-label="switch theme"
          onClick={() => {
            const next = colorMode == "dark" ? "light" : "dark";
            updateThemeColor(next);
            setTheme(next);
          }}
        >
          {colorMode === "light" ? (
            <MoonIcon key="moon" className="h-4 w-4 animate-pop-in" />
          ) : (
            <SunIcon key="sun" className="h-4 w-4 animate-pop-in" />
          )}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="relative">
              <Bars3Icon className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="menuList min-w-[210px]">
            {isSudo() && (
              <>
                <DropdownMenuItem
                  className="gap-2.5 text-sm"
                  onClick={onEditingHosts.bind(null, true)}
                >
                  <LinkIcon className="h-4 w-4 text-muted-foreground" />
                  {t("header.hostSettings")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2.5 text-sm whitespace-normal"
                  onClick={() => {
                    useDashboard.setState({ isEditingClientRouting: true });
                  }}
                >
                  <MapIcon className="h-4 w-4 text-muted-foreground" />
                  {t("header.clientRouting")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2.5 text-sm"
                  onClick={onEditingNodes.bind(null, true)}
                >
                  <SquaresPlusIcon className="h-4 w-4 text-muted-foreground" />
                  {t("header.nodeSettings")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2.5 text-sm"
                  onClick={onShowingNodesUsage.bind(null, true)}
                >
                  <ChartPieIcon className="h-4 w-4 text-muted-foreground" />
                  {t("header.nodesUsage")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2.5 text-sm"
                  onClick={() => {
                    useDashboard.setState({ isEditingPanelSettings: true });
                  }}
                >
                  <AdjustmentsHorizontalIcon className="h-4 w-4 text-muted-foreground" />
                  {t("header.panelSettings")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2.5 text-sm"
                  onClick={onResetAllUsage.bind(null, true)}
                >
                  <DocumentMinusIcon className="h-4 w-4 text-muted-foreground" />
                  {t("resetAllUsage")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              className="gap-2.5 text-sm"
              onClick={() => setCreditsOpen(true)}
            >
              <HeartIcon className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1">{t("header.credits")}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="gap-2.5 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive"
              asChild
            >
              <Link to="/login" className="flex items-center gap-2.5">
                <ArrowLeftOnRectangleIcon className="h-4 w-4" />
                {t("header.logout")}
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <CreditsModal open={isCreditsOpen} onOpenChange={setCreditsOpen} />
    </header>
  );
};
