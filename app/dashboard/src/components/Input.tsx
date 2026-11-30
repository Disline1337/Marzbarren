import { XMarkIcon } from "@heroicons/react/24/outline";
import { Button } from "components/ui/button";
import { Input as UiInput } from "components/ui/input";
import { Label } from "components/ui/label";
import { cn } from "lib/utils";
import React, { PropsWithChildren, ReactNode } from "react";

export type InputProps = PropsWithChildren<
  {
    value?: string | number;
    className?: string;
    endAdornment?: ReactNode;
    startAdornment?: ReactNode;
    type?: string;
    placeholder?: string;
    onChange?: (e: any) => void;
    onBlur?: (e: any) => void;
    onClick?: (e: any) => void;
    name?: string;
    error?: string;
    disabled?: boolean;
    step?: number;
    label?: string;
    clearable?: boolean;
  } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "size" | "value">
>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      disabled,
      step,
      label,
      className,
      startAdornment,
      endAdornment,
      type = "text",
      placeholder,
      onChange,
      onBlur,
      name,
      value,
      onClick,
      error,
      clearable = false,
      id,
      ...props
    },
    ref
  ) => {
    const clear = () => {
      if (onChange)
        onChange({
          target: {
            value: "",
            name,
          },
        });
    };
    const inputId = id || name;
    const showClear = Boolean(clearable && value && String(value).length);
    const hasAddon = Boolean(startAdornment || endAdornment || showClear);

    return (
      <div className="w-full">
        {label && (
          <Label htmlFor={inputId} className="mb-1 block text-sm font-medium">
            {label}
          </Label>
        )}
        <div
          className={cn(
            "flex w-full items-stretch rounded-lg",
            hasAddon &&
              "overflow-hidden border border-input bg-card shadow-sm transition-colors hover:border-foreground/20 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/25",
            disabled && "cursor-not-allowed bg-muted opacity-50",
            error && "border-destructive"
          )}
        >
          {startAdornment && (
            <div className="flex items-center border-r border-input bg-muted/60 px-3 text-sm text-muted-foreground">
              {startAdornment}
            </div>
          )}
          <UiInput
            id={inputId}
            name={name}
            ref={ref}
            step={step}
            className={cn(
              "h-10 flex-1",
              hasAddon &&
                "rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0",
              className
            )}
            type={type}
            placeholder={placeholder}
            onChange={onChange}
            onBlur={onBlur}
            value={value}
            onClick={onClick}
            disabled={disabled}
            {...props}
          />
          {endAdornment && (
            <div className="flex items-center border-l border-input bg-muted/40 px-3 text-sm text-muted-foreground">
              {endAdornment}
            </div>
          )}
          {showClear && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-auto w-9 shrink-0 rounded-none"
              onClick={clear}
            >
              <XMarkIcon className="h-4 w-4" />
            </Button>
          )}
        </div>
        {!!error && <p className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
    );
  }
);
