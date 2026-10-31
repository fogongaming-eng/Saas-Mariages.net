import * as React from "react";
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

const tactileCardVariants = cva(
  "group relative flex flex-col gap-4 rounded-[var(--tactile-radius-lg)] border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] text-[var(--tactile-soft)] shadow-[var(--tactile-e1)] transition-[transform,box-shadow,border-color] duration-[var(--tactile-dur-surface)] ease-[cubic-bezier(0.2,0.8,0.2,1)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--tactile-soft)] focus-visible:outline-offset-5 disabled:pointer-events-none disabled:opacity-60",
  {
    variants: {
      variant: {
        default: "",
        selected:
          "border-[var(--tactile-slate)] shadow-[var(--tactile-e2)]",
        quiet: "bg-[var(--tactile-l1)] shadow-none",
      },
      size: {
        sm: "p-4 gap-3",
        md: "p-6 gap-4",
        lg: "p-8 gap-6",
      },
      interactive: {
        true: "cursor-pointer hover:-translate-y-0.5 hover:shadow-[var(--tactile-e2)] hover:border-[var(--tactile-slate)] active:scale-[0.985]",
        false: "",
      },
      glow: {
        true: "tactile-glow",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
      interactive: false,
      glow: false,
    },
  }
);

export interface TactileCardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof tactileCardVariants> {
  accent?: TactileAccent;
  disabled?: boolean;
}

const TactileCard = React.forwardRef<HTMLDivElement, TactileCardProps>(
  ({ className, variant, size, interactive, glow, accent, disabled, style, ...props }, ref) => {
    const accentValue = accent ? ACCENTS[accent] : undefined;
    return (
      <div
        ref={ref}
        data-slot="tactile-card"
        aria-disabled={disabled || props["aria-disabled"]}
        className={cn(tactileCardVariants({ variant, size, interactive, glow }), disabled && "pointer-events-none opacity-60", className)}
        style={{ ...style, ...(accentValue ? { ["--tactile-accent" as string]: accentValue } : {}) }}
        {...props}
      />
    );
  }
);
TactileCard.displayName = "TactileCard";

function TactileCardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="tactile-card-header" className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

function TactileCardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="tactile-card-title"
      className={cn("text-base font-medium leading-none tracking-tight text-[var(--tactile-soft)]", className)}
      {...props}
    />
  );
}

function TactileCardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="tactile-card-description"
      className={cn("text-sm text-[var(--tactile-muted)]", className)}
      {...props}
    />
  );
}

function TactileCardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="tactile-card-content" className={cn("text-sm text-[var(--tactile-dim)]", className)} {...props} />;
}

function TactileCardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="tactile-card-footer"
      className={cn("flex items-center gap-2 border-t border-[var(--tactile-sep)] pt-4", className)}
      {...props}
    />
  );
}

export {
  TactileCard,
  TactileCardHeader,
  TactileCardTitle,
  TactileCardDescription,
  TactileCardContent,
  TactileCardFooter,
  tactileCardVariants,
};
export default TactileCard;
