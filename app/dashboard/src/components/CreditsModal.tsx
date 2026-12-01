import {
  ArrowTopRightOnSquareIcon,
  CodeBracketIcon,
  HeartIcon,
  SparklesIcon,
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
import {
  AUTHOR_URL,
  DONATION_URL,
  ORGANIZATION_URL,
  REPO_URL,
  UPSTREAM_REPO_URL,
} from "constants/Project";
import { useDashboard } from "contexts/DashboardContext";
import { FC } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";

type CreditsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const CreditsModal: FC<CreditsModalProps> = ({ open, onOpenChange }) => {
  const { version } = useDashboard();
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6 text-lg font-semibold">
            <Icon color="primary">
              <HeartIcon className="h-5 w-5 text-white" />
            </Icon>
            <span>{t("credits.title")}</span>
            {version && (
              <Badge
                variant="secondary"
                className="font-mono text-xs font-medium"
              >
                v{version}
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="mt-2 flex flex-col gap-3">
          {/* Fork / Maintainer card */}
          <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <SparklesIcon className="h-4 w-4 text-primary" />
                  <span className="text-xs font-medium uppercase tracking-wider text-primary">
                    {t("credits.maintainer")}
                  </span>
                </div>
                <p className="text-base font-semibold tracking-tight">
                  Marzbarren
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("credits.maintainerDesc")}
                </p>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Button size="sm" className="h-8 gap-1.5 text-xs" asChild>
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  <CodeBracketIcon className="h-3.5 w-3.5" />
                  <span>Disline1337/Marzbarren</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 opacity-80" />
                </a>
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                asChild
              >
                <a href={AUTHOR_URL} target="_blank" rel="noreferrer">
                  <span>@Disline1337</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 opacity-70" />
                </a>
              </Button>
            </div>
          </div>

          {/* Upstream / Original developer card */}
          <div className="rounded-xl border border-border/80 bg-card/50 p-4">
            <div className="space-y-1">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("credits.original")}
              </span>
              <p className="text-base font-semibold tracking-tight">
                Marzban · Gozargah
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t("credits.originalDesc")}
              </p>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="h-8 gap-1.5 text-xs"
                asChild
              >
                <a href={UPSTREAM_REPO_URL} target="_blank" rel="noreferrer">
                  <CodeBracketIcon className="h-3.5 w-3.5" />
                  <span>Gozargah/Marzban</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 opacity-70" />
                </a>
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                asChild
              >
                <a href={ORGANIZATION_URL} target="_blank" rel="noreferrer">
                  <span>Gozargah</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 opacity-70" />
                </a>
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                asChild
              >
                <a href={DONATION_URL} target="_blank" rel="noreferrer">
                  <HeartIcon className="h-3.5 w-3.5 text-rose-500" />
                  <span>{t("credits.supportUpstream")}</span>
                </a>
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-4 border-t border-border/60 pt-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t("credits.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
