"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

import { TactileTilt } from "@/components/ui/tactile-tilt";

export type TactileFolderVariant = "light" | "dark" | "stack";

export interface TactileFolderProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: TactileFolderVariant;
  art?: string;
  action?: React.ReactNode;
  actionIcon?: React.ReactNode;
  actionLabel?: string;
  onActionClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  title?: React.ReactNode;
  label?: React.ReactNode;
  description?: React.ReactNode;
  count?: React.ReactNode;
}

const DEFAULT_ART =
  "linear-gradient(135deg, var(--tactile-violet), var(--tactile-cyan))";

const ART_GRADIENTS = {
  marriage1: "linear-gradient(135deg, #1e3a5f, #b224eb)", // Bleu nuit / cuivre rosé satiné
  marriage2: "linear-gradient(135deg, #8b5cf6, #ec4899)", // Lavande / nacre violette
  marriage3: "linear-gradient(135deg, #059669, #14b8a6)", // Version Stealth : émeraude, graphite, éclat rubis
  marriage4: "linear-gradient(135deg, #14b8a6, #f8f9fa)", // Vert menthe givrée / crème pâle
};
type VariantStyle = {
  color: string;
  back1: string;
  back2: string;
  sheet: string;
  clipPath?: string;
};

const VARIANT_STYLES: Record<TactileFolderVariant, VariantStyle> = {
  light: {
    color: "#1a1a1a",
    back1: "linear-gradient(180deg, #f5f3f7 0%, #d7d3dc 100%)",
    back2: "linear-gradient(180deg, #e4e0e8 0%, #faf8fb 65%)",
    sheet: "linear-gradient(180deg, #e8e5ec 0%, #c9c5d0 100%)",
  },
  dark: {
    color: "var(--tactile-soft)",
    back1: "linear-gradient(180deg, #262626 0%, #1b1b1b 100%)",
    back2: "linear-gradient(180deg, #2a2a2a 0%, #1f1f1f 100%)",
    sheet: "linear-gradient(180deg, #1f1f1f 0%, #141414 100%)",
  },
  stack: {
    color: "var(--tactile-soft)",
    back1: "linear-gradient(180deg, #142b23 0%, #0f1a16 100%)",
    back2: "linear-gradient(180deg, #263f33 0%, #18281f 100%)",
    sheet: "linear-gradient(180deg, #1a2a24 0%, #0f1a16 100%)",
    clipPath: "polygon(0 0, 100% 0, 100% 78%, 50% 100%, 0 78%)",
dotMatrix: "radial-gradient(rgba(255,255,255,0.08) 0.7px, transparent 0.8px)"
  },
};

const TactileFolder = React.forwardRef<HTMLDivElement, TactileFolderProps>(
  (
    {
      className,
      variant = "light",
      art,
      action,
      actionIcon,
      actionLabel,
      onActionClick,
      title,
      label,
      description,
      count,
      children,
      style,
      onClick,
      onKeyDown,
      tabIndex,
      ...props
    },
    ref,
  ) => {
    const vStyle = VARIANT_STYLES[variant];
    const resolvedLabel = label ?? title;
    const resolvedCount = count ?? description;
    const resolvedAction = actionIcon ?? action ?? "+";
    const resolvedArt = art ?? DEFAULT_ART;

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if ((e.key === "Enter" || e.key === " ") && onClick) {
        e.preventDefault();
        onClick(e as unknown as React.MouseEvent<HTMLDivElement>);
      }
    };

    return (
      <div
        ref={ref}
        data-slot="tactile-folder"
        data-variant={variant}
        tabIndex={tabIndex ?? (onClick ? 0 : undefined)}
        role={onClick ? "button" : undefined}
        onClick={onClick}
        onKeyDown={handleKeyDown}
        className={cn(
          "tactile-folder relative inline-block w-64 select-none",
          "transition-transform duration-200 ease-out",
          "hover:-translate-y-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--tactile-violet)]",
          className,
        )}
        style={{ ...style }}
        {...props}
      >
        <div
          className="sheet back1 absolute inset-x-2 top-2 h-full rounded-[18px] border"
          aria-hidden="true"
          style={{
            transform: "translate(0, -14px) rotate(-1.2deg)",
            boxShadow: "0 6px 18px rgba(0,0,0,0.25)",
            borderColor: "rgba(255,255,255,0.18)",
            background: vStyle.back1,
          }}
        />
        <div
          className="sheet back2 absolute inset-x-1 top-1 h-full rounded-[18px] border"
          aria-hidden="true"
          style={{
            transform: "translate(0, -7px) rotate(0.8deg)",
            boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
            borderColor: "rgba(255,255,255,0.18)",
            background: vStyle.back2,
          }}
        />
        <div
          className="sheet absolute inset-x-0 top-0 h-full rounded-[20px] border"
          aria-hidden="true"
          style={{
            background: vStyle.sheet,
            borderColor: "rgba(255,255,255,0.12)",
            boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
          }}
        />

        <div
          className="cover relative overflow-hidden rounded-[20px] border"
          style={{
            color: vStyle.color,
            borderColor: "rgba(255,255,255,0.8)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -10px 18px rgba(130,119,141,0.08), 0 13px 16px rgba(0,0,0,0.28)",
            background: "transparent",
            minHeight: "208px",
          }}
        >
          <div
            className="art absolute inset-x-0 top-0 h-[42%] w-full"
            aria-hidden="true"
            style={{
              background: resolvedArt,
              backgroundSize: "cover",
              borderRadius: "13px 13px 0 0",
              boxShadow: "0 2px 10px rgba(0,0,0,0.12)",
              clipPath: vStyle.clipPath,
            }}
          />
          <div
            className="sheen pointer-events-none absolute inset-0"
            aria-hidden="true"
            style={{
              background:
                "linear-gradient(115deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.12) 38%, transparent 62%)",
            }}
          />

          <div className="relative z-10 flex h-full min-h-[208px] flex-col justify-between p-4">
            <div className="space-y-1">{children}</div>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                {resolvedLabel ? (
                  <p
                    className="label truncate text-sm font-semibold tracking-tight"
                    style={{ fontFamily: "var(--font-inter, Inter, ui-sans-serif, system-ui, sans-serif)" }}
                  >
                    {resolvedLabel}
                  </p>
                ) : null}
                {resolvedCount ? (
                  <p
                    className="count truncate text-xs opacity-70"
                    style={{ fontFamily: "var(--font-inter, Inter, ui-sans-serif, system-ui, sans-serif)" }}
                  >
                    {resolvedCount}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={
                  actionLabel ?? (typeof resolvedAction === "string" ? resolvedAction : "Action")
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onActionClick?.(e);
                }}
                className="action flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-[9px] border text-sm font-bold shadow-[0_4px_10px_rgba(0,0,0,0.25)] transition-transform active:scale-95"
                style={{
                  background: "rgba(255,255,255,0.78)",
                  color: "#1a1a1a",
                  borderColor: "rgba(0,0,0,0.12)",
                }}
              >
                {resolvedAction}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
TactileFolder.displayName = "TactileFolder";

export { TactileFolder };
export default TactileFolder;
