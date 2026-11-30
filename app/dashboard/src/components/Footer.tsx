import { ORGANIZATION_URL, REPO_URL } from "constants/Project";
import { useDashboard } from "contexts/DashboardContext";
import { cn } from "lib/utils";
import { FC, HTMLAttributes } from "react";

export const Footer: FC<HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => {
  const { version } = useDashboard();
  return (
    <footer
      className={cn(
        "relative flex w-full flex-row items-center border-t border-border/60 pt-4",
        className
      )}
      {...props}
    >
      <p className="inline-block flex-grow text-center text-xs text-muted-foreground">
        <a
          className="font-medium text-primary/90 transition-colors hover:text-primary hover:underline"
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
        >
          Marzban
        </a>
        {version ? ` v${version} · ` : " · "}
        Made with ❤️ in{" "}
        <a
          className="font-medium text-primary/90 transition-colors hover:text-primary hover:underline"
          href={ORGANIZATION_URL}
          target="_blank"
          rel="noreferrer"
        >
          Gozargah
        </a>
      </p>
    </footer>
  );
};
