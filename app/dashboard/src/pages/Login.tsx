import {
  ArrowRightOnRectangleIcon,
  MoonIcon,
  SunIcon,
} from "@heroicons/react/24/outline";
import { zodResolver } from "@hookform/resolvers/zod";
import { ReactComponent as Logo } from "assets/logo.svg";
import { Footer } from "components/Footer";
import { Input } from "components/Input";
import { Language } from "components/Language";
import { Button } from "components/ui/button";
import { useTheme } from "next-themes";
import { FC, useEffect, useState } from "react";
import { FieldValues, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { fetch } from "service/http";
import { removeAuthToken, setAuthToken } from "utils/authStorage";
import { updateThemeColor } from "utils/themeColor";
import { z } from "zod";

const schema = z.object({
  username: z.string().min(1, "login.fieldRequired"),
  password: z.string().min(1, "login.fieldRequired"),
});

export const LogoIcon = () => (
  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20 shadow-sm">
    <Logo className="h-8 w-8" style={{ strokeWidth: "10px" }} />
  </div>
);

export const Login: FC = () => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const colorMode = theme === "dark" ? "dark" : "light";
  let location = useLocation();
  const {
    register,
    formState: { errors },
    handleSubmit,
  } = useForm({
    resolver: zodResolver(schema),
  });
  useEffect(() => {
    removeAuthToken();
    if (location.pathname !== "/login") {
      navigate("/login", { replace: true });
    }
  }, []);
  const login = (values: FieldValues) => {
    setError("");
    const formData = new FormData();
    formData.append("username", values.username);
    formData.append("password", values.password);
    formData.append("grant_type", "password");
    setLoading(true);
    fetch("/admin/token", { method: "post", body: formData })
      .then(({ access_token: token }) => {
        setAuthToken(token);
        navigate("/");
      })
      .catch((err) => {
        setError(err.response._data.detail);
      })
      .finally(setLoading.bind(null, false));
  };
  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between p-4 sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.11),transparent_60%)] dark:bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.16),transparent_60%)]"
      />
      <div className="mx-auto flex w-full max-w-[1380px] justify-end gap-2">
        <Language />
        <Button
          size="icon"
          variant="outline"
          aria-label="switch theme"
          onClick={() => {
            const next = colorMode === "dark" ? "light" : "dark";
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
      </div>

      <div className="my-auto flex w-full items-center justify-center py-8">
        <div className="animate-fade-up w-full max-w-[400px] rounded-2xl border border-border/80 bg-card/95 p-7 shadow-xl backdrop-blur-xl sm:p-8">
          <div className="flex w-full flex-col items-center gap-2 text-center">
            <LogoIcon />
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">
              {t("login.loginYourAccount")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("login.welcomeBack")}
            </p>
          </div>
          <form onSubmit={handleSubmit(login)} className="mt-6">
            <div className="flex flex-col gap-4">
              <Input
                label={t("username")}
                placeholder={t("username")}
                autoComplete="username"
                {...register("username")}
                error={t(errors?.username?.message as string)}
              />
              <Input
                label={t("password")}
                type="password"
                placeholder={t("password")}
                autoComplete="current-password"
                {...register("password")}
                error={t(errors?.password?.message as string)}
              />
              {error && (
                <div className="animate-fade-up-sm flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                  {error}
                </div>
              )}
              <Button
                disabled={loading}
                type="submit"
                className="mt-1 h-10 w-full"
              >
                {loading ? (
                  <svg
                    className="h-4 w-4 animate-spin"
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
                ) : (
                  <ArrowRightOnRectangleIcon className="h-4 w-4" />
                )}
                {t("login")}
              </Button>
            </div>
          </form>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1380px]">
        <Footer />
      </div>
    </div>
  );
};

export default Login;
