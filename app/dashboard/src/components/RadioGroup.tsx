import { ChevronDownIcon } from "@heroicons/react/24/outline";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "components/ui/accordion";
import { Badge } from "components/ui/badge";
import { Checkbox } from "components/ui/checkbox";
import { Input } from "components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "components/ui/select";
import { shadowsocksMethods, XTLSFlows } from "constants/Proxies";
import {
  InboundType,
  ProtocolType,
  useDashboard,
} from "contexts/DashboardContext";
import { t } from "i18next";
import { cn } from "lib/utils";
import { FC, forwardRef, useState } from "react";
import {
  ControllerRenderProps,
  useFormContext,
  useWatch,
} from "react-hook-form";

const NONE = "__none__";

const InboundCard: FC<{
  inbound: InboundType;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}> = ({ inbound, checked, disabled, onCheckedChange }) => {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-lg border border-border/80 bg-card/60 px-3 py-2 text-sm font-medium capitalize transition-colors hover:bg-accent/50",
        checked &&
          "border-primary/40 bg-primary/5 font-medium ring-1 ring-primary/30"
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <Checkbox
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          className="inbound-item pointer-events-none"
        />
        <span
          className={cn(
            "truncate text-xs uppercase text-foreground",
            checked ? "opacity-100" : "opacity-75"
          )}
        >
          {inbound.tag}{" "}
          <span className="text-muted-foreground">({inbound.network})</span>
        </span>
      </span>
      {inbound.tls && inbound.tls != "none" && (
        <Badge variant="secondary" className="text-[11px] opacity-85">
          {inbound.tls}
        </Badge>
      )}
    </label>
  );
};

const ProtocolSelect: FC<{
  name: string;
  options: { title: string; value: string }[];
  disabled?: boolean;
}> = ({ name, options, disabled }) => {
  const form = useFormContext();
  const current = (useWatch({ name, control: form.control }) as string) ?? "";
  const value = current === "" ? NONE : current;
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) =>
        form.setValue(name, next === NONE ? "" : next, {
          shouldDirty: true,
          shouldValidate: true,
        })
      }
    >
      <SelectTrigger className="h-9 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((entry) => (
          <SelectItem
            key={entry.title}
            value={entry.value === "" ? NONE : entry.value}
          >
            {entry.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const RadioCard: FC<{
  disabled?: boolean;
  title: string;
  description: string;
  toggleAccordion: () => void;
  isSelected: boolean;
  onToggle: (checked: boolean) => void;
}> = ({
  disabled,
  title,
  description,
  toggleAccordion,
  isSelected,
  onToggle,
}) => {
  const form = useFormContext();
  const { inbounds } = useDashboard();
  const [inBoundDefaultValue] = useWatch({
    name: [`inbounds.${title}`],
    control: form.control,
  });
  const selectedInbounds: string[] = inBoundDefaultValue || [];

  const setInbounds = (next: string[]) => {
    form.setValue(`inbounds.${title}`, next);
    if (next.length === 0) {
      const selected_proxies = form.getValues("selected_proxies");
      form.setValue(
        `selected_proxies`,
        selected_proxies.filter((p: string) => p !== title)
      );
      toggleAccordion();
    }
  };

  const protocolInbounds =
    useDashboard.getState().inbounds.get(title as ProtocolType) || [];
  const isPartialSelected =
    !!inBoundDefaultValue &&
    isSelected &&
    protocolInbounds.length !== selectedInbounds.length;
  const protocolHasInbound = protocolInbounds.length > 0;
  const shouldBeDisabled = !isSelected && !protocolHasInbound;

  return (
    <AccordionItem
      value={title}
      disabled={!protocolHasInbound}
      className={cn(
        "overflow-hidden rounded-xl border border-border/80 transition-all",
        shouldBeDisabled ? "bg-muted/30 opacity-55" : "bg-card/80 hover:border-border",
        isSelected &&
          "border-primary/45 bg-primary/[0.04] ring-1 ring-primary/30"
      )}
    >
      <div className="relative flex items-center">
        <label
          className={cn(
            "relative flex min-w-0 flex-1 items-start gap-3 px-3.5 py-2.5",
            shouldBeDisabled
              ? "pointer-events-none cursor-not-allowed"
              : "cursor-pointer"
          )}
        >
          <Checkbox
            checked={isSelected}
            disabled={disabled || shouldBeDisabled}
            onCheckedChange={(value) => {
              if (shouldBeDisabled) return;
              onToggle(value === true);
            }}
            className="mt-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p
                className={cn(
                  "text-sm uppercase tracking-tight",
                  shouldBeDisabled
                    ? "text-muted-foreground/70"
                    : "text-foreground",
                  isSelected ? "font-semibold" : "font-medium opacity-85"
                )}
              >
                {title}
              </p>
              {isSelected && protocolHasInbound && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums",
                    isPartialSelected
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      : "bg-primary/10 text-primary"
                  )}
                >
                  {selectedInbounds.length}/{protocolInbounds.length}
                </span>
              )}
            </div>
            <p
              className={cn(
                "mt-0.5 text-xs leading-snug",
                shouldBeDisabled
                  ? "text-muted-foreground/60"
                  : "text-muted-foreground"
              )}
            >
              {description}
            </p>
          </div>
        </label>
        {isSelected && protocolHasInbound && (
          <AccordionTrigger className="mr-1.5 h-auto w-auto shrink-0 flex-none p-0 hover:no-underline [&>svg:last-child]:hidden [&[data-state=open]>span>svg]:rotate-180">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <ChevronDownIcon className="h-4 w-4 transition-transform duration-200" />
            </span>
          </AccordionTrigger>
        )}
      </div>
      <AccordionContent className="px-3 pb-3 pt-0">
        <div className="flex w-full flex-col gap-3 rounded-lg border border-border/70 bg-muted/35 p-3">
          <div className="flex w-full flex-col items-start gap-1.5">
            <p className="text-xs font-medium capitalize text-muted-foreground">
              {t("inbound")}
            </p>
            <div className="flex w-full flex-col gap-1.5">
              {(
                (inbounds.get(title as ProtocolType) as InboundType[]) || []
              ).map((inbound) => (
                <InboundCard
                  key={inbound.tag}
                  inbound={inbound}
                  checked={selectedInbounds.includes(inbound.tag)}
                  disabled={disabled}
                  onCheckedChange={(checked) => {
                    const next = checked
                      ? [...selectedInbounds, inbound.tag]
                      : selectedInbounds.filter((tag) => tag !== inbound.tag);
                    setInbounds(next);
                  }}
                />
              ))}
            </div>
          </div>

          {title === "vmess" && isSelected && (
            <label className="flex w-full flex-col items-start gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                ID
              </span>
              <Input
                className="h-9 font-mono text-xs"
                placeholder={t("userDialog.generatedByDefault")}
                disabled={disabled}
                {...form.register("proxies.vmess.id")}
              />
            </label>
          )}
          {title === "vless" && isSelected && (
            <div className="flex w-full flex-col items-start gap-2.5">
              <label className="flex w-full flex-col items-start gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  ID
                </span>
                <Input
                  className="h-9 font-mono text-xs"
                  placeholder={t("userDialog.generatedByDefault")}
                  disabled={disabled}
                  {...form.register("proxies.vless.id")}
                />
              </label>
              <label className="flex w-full flex-col items-start gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Flow
                </span>
                <ProtocolSelect
                  name="proxies.vless.flow"
                  options={XTLSFlows}
                  disabled={disabled}
                />
              </label>
            </div>
          )}
          {title === "trojan" && isSelected && (
            <label className="flex w-full flex-col items-start gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t("password")}
              </span>
              <Input
                className="h-9 font-mono text-xs"
                placeholder={t("userDialog.generatedByDefault")}
                disabled={disabled}
                {...form.register("proxies.trojan.password")}
              />
            </label>
          )}
          {title === "hysteria" && isSelected && (
            <label className="flex w-full flex-col items-start gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t("password")}
              </span>
              <Input
                className="h-9 font-mono text-xs"
                placeholder={t("userDialog.generatedByDefault")}
                disabled={disabled}
                {...form.register("proxies.hysteria.auth")}
              />
            </label>
          )}
          {title === "shadowsocks" && isSelected && (
            <div className="flex w-full flex-col items-start gap-2.5">
              <label className="flex w-full flex-col items-start gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("password")}
                </span>
                <Input
                  className="h-9 font-mono text-xs"
                  placeholder={t("userDialog.generatedByDefault")}
                  disabled={disabled}
                  {...form.register("proxies.shadowsocks.password")}
                />
              </label>
              <label className="flex w-full flex-col items-start gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("userDialog.method")}
                </span>
                <ProtocolSelect
                  name="proxies.shadowsocks.method"
                  options={shadowsocksMethods.map((method) => ({
                    title: method,
                    value: method,
                  }))}
                  disabled={disabled}
                />
              </label>
            </div>
          )}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
};

export type RadioListType = {
  title: string;
  description: string;
};

export type RadioGroupProps = ControllerRenderProps & {
  list: RadioListType[];
  disabled?: boolean;
};

export const RadioGroup = forwardRef<HTMLDivElement, RadioGroupProps>(
  ({ name, list, onChange, disabled, ...props }, ref) => {
    const form = useFormContext();
    const [expandedAccordions, setExpandedAccordions] = useState<string[]>([]);
    const selected: string[] = props.value || [];

    const toggleAccordion = (title: string) => {
      setExpandedAccordions((current) =>
        current.includes(title)
          ? current.filter((item) => item !== title)
          : [...current, title]
      );
    };

    const toggleProtocol = (title: string, checked: boolean) => {
      const protocolInbounds =
        useDashboard.getState().inbounds.get(title as ProtocolType) || [];
      if (checked && protocolInbounds.length === 0) return;

      const next = checked
        ? selected.includes(title)
          ? selected
          : [...selected, title]
        : selected.filter((item) => item !== title);

      if (checked && !selected.includes(title)) {
        form.setValue(
          `inbounds.${title}`,
          protocolInbounds.map((inbound) => inbound.tag)
        );
      }
      setExpandedAccordions((current) =>
        current.filter((item) => next.includes(item))
      );

      onChange({
        target: {
          value: next,
          name,
        },
      });
    };

    return (
      <Accordion
        type="multiple"
        value={expandedAccordions}
        onValueChange={setExpandedAccordions}
      >
        <div ref={ref} className="flex flex-col items-stretch gap-2">
          {list.map((value) => (
            <RadioCard
              toggleAccordion={() => toggleAccordion(value.title)}
              disabled={disabled}
              key={value.title}
              title={value.title}
              description={value.description}
              isSelected={selected.includes(value.title)}
              onToggle={(checked) => toggleProtocol(value.title, checked)}
            />
          ))}
        </div>
      </Accordion>
    );
  }
);
