import { CheckIcon, LanguageIcon } from "@heroicons/react/24/outline";
import { Button } from "components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "components/ui/dropdown-menu";
import { FC, ReactNode } from "react";
import { useTranslation } from "react-i18next";

type HeaderProps = {
  actions?: ReactNode;
};

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fa", label: "فارسی" },
  { code: "zh-cn", label: "简体中文" },
  { code: "ru", label: "Русский" },
];

export const Language: FC<HeaderProps> = () => {
  const { i18n } = useTranslation();

  const changeLanguage = (lang: string) => {
    i18n.changeLanguage(lang);
  };

  const active = (i18n.language || "en").toLowerCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="change language">
          <LanguageIcon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[140px]">
        {LANGUAGES.map((lang) => {
          const isCurrent =
            active === lang.code || active.startsWith(`${lang.code}-`);
          return (
            <DropdownMenuItem
              key={lang.code}
              className="justify-between text-sm"
              onClick={() => changeLanguage(lang.code)}
            >
              <span>{lang.label}</span>
              {isCurrent && <CheckIcon className="h-4 w-4 text-primary" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
