import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const ACCENTS = {
  blue: "var(--tactile-blue)",
  cyan: "var(--tactile-cyan)",
  violet: "var(--tactile-violet)",
  pink: "var(--tactile-pink)",
  magenta: "var(--tactile-magenta)",
  red: "var(--tactile-red)",
  orange: "var(--tactile-orange)",
  yellow: "var(--tactile-yellow)",
  green: "var(--tactile-green)",
  teal: "var(--tactile-teal)",
  indigo: "var(--tactile-indigo)",
  iris: "var(--tactile-iris)",
} as const;

export type TactileAccent = keyof typeof ACCENTS;

const tactileButtonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--tactile-radius-sm)] text-sm font-medium transition-[transform,background,box-shadow,border-color,color] duration-[var(--tactile-dur-micro)] ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--tactile-soft)] focus-visible:outline-offset-5 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 active:scale-[0.985]",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--tactile-soft)] text-[var(--tactile-l0)] shadow-[var(--tactile-e1)] hover:bg-[var(--tactile-white)] hover:shadow-[var(--tactile-e2)]",
        secondary:
          "bg-[var(--tactile-l2)] text-[var(--tactile-soft)] border border-[var(--tactile-sep)] shadow-[var(--tactile-e1)] hover:border-[var(--tactile-slate)] hover:shadow-[var(--tactile-e2)]",
        quiet:
          "bg-transparent text-[var(--tactile-dim)] border border-[var(--tactile-sep)] hover:text-[var(--tactile-soft)] hover:border-[var(--tactile-slate)]",
        destructive:
          "bg-[var(--tactile-red)] text-[var(--tactile-white)] shadow-[var(--tactile-e1)] hover:opacity-90",
        accent:
          "text-[var(--tactile-l0)] shadow-[var(--tactile-e1)] hover:opacity-90 hover:shadow-[var(--tactile-e2)]",
      },
      size: {
        sm: "h-9 px-3",
        md: "h-10 px-4 py-2",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface TactileButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof tactileButtonVariants> {
  asChild?: boolean;
  accent?: TactileAccent;
  loading?: boolean;
  loadingText?: string;
}

const TactileButton = React.forwardRef<HTMLButtonElement, TactileButtonProps>(
  ({ className, variant, size, asChild = false, accent, loading = false, loadingText, children, disabled, style, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const accentValue = accent ? ACCENTS[accent] : undefined;
    const isAccentVariant = variant === "accent" || !!accent;
    const accentBg = isAccentVariant && accentValue ? accentValue : undefined;
    return (
      <Comp
        ref={ref}
        data-slot="tactile-button"
        aria-busy={loading || undefined}
        aria-disabled={disabled || loading || undefined}
        disabled={disabled || loading}
        className={cn(tactileButtonVariants({ variant, size, className }))}
        style={{
          ...style,
          ...(accentBg ? { background: accentBg, color: "var(--tactile-l0)" } : {}),
          ...(accentValue && variant !== "accent" ? { ["--tactile-accent" as string]: accentValue } : {}),
        }}
        {...props}
      >
        {loading ? (
          <>
            <svg
              className="animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <span>{loadingText ?? "Chargement…"}</span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  }
);
TactileButton.displayName = "TactileButton";

export { TactileButton, tactileButtonVariants };
export default TactileButton;
