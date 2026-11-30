import { cn } from "lib/utils";
import { FC } from "react";
import { relativeExpiryDate } from "utils/dateFormatter";

type UserStatusProps = {
  lastOnline: string | null;
  className?: string;
};

const convertDateFormat = (lastOnline: string | null): number | null => {
  if (!lastOnline) {
    return null;
  }

  const date = new Date(lastOnline + "Z");
  return Math.floor(date.getTime() / 1000);
};

export const OnlineStatus: FC<UserStatusProps> = ({
  lastOnline,
  className,
}) => {
  const currentTimeInSeconds = Math.floor(Date.now() / 1000);
  const unixTime = convertDateFormat(lastOnline);

  const timeDifferenceInSeconds = unixTime
    ? currentTimeInSeconds - unixTime
    : null;
  const isOnline =
    timeDifferenceInSeconds !== null && timeDifferenceInSeconds <= 60;
  const dateInfo = unixTime
    ? relativeExpiryDate(unixTime)
    : { status: "", time: "Not Connected Yet" };

  return (
    <span
      className={cn(
        "inline-block text-xs tabular-nums",
        isOnline
          ? "font-medium text-emerald-600 dark:text-emerald-400"
          : "text-muted-foreground/80",
        className
      )}
    >
      {isOnline
        ? "Online"
        : timeDifferenceInSeconds
        ? `${dateInfo.time} ago`
        : dateInfo.time}
    </span>
  );
};
