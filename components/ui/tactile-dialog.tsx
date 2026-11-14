"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"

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
} as const

export type TactileAccent = keyof typeof ACCENTS

const TactileDialog = DialogPrimitive.Root

const TactileDialogTrigger = DialogPrimitive.Trigger

const TactileDialogPortal = DialogPrimitive.Portal

const TactileDialogClose = DialogPrimitive.Close

const TactileDialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/80 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
))
TactileDialogOverlay.displayName = DialogPrimitive.Overlay.displayName

export interface TactileDialogContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  accent?: TactileAccent
  glow?: boolean
}

const TactileDialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  TactileDialogContentProps
>(({ className, children, accent, glow, ...props }, ref) => {
  const accentValue = accent ? ACCENTS[accent] : undefined
  return (
    <TactileDialogPortal>
      <TactileDialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        aria-modal="true"
        className={cn(
          "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-popover border rounded-2xl shadow-2xl p-6 text-popover-foreground",
          // La croix de fermeture est le dernier enfant : sans cette règle, « space-y-* » laissait sous le dernier
          // élément visible une marge en plus du rembourrage (bas de fenêtre plus haut que le haut).
          "[&>:nth-last-child(2)]:mb-0",
          "duration-[var(--tactile-dur-modal)] ease-[var(--tactile-ease-appear)]",
          "data-[state=open]:animate-in data-[state=closed]:animate-out",
          "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          "data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%]",
          "data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
          glow && "tactile-glow",
          className,
        )}
        style={{ ...(accentValue ? { ["--tactile-accent" as string]: accentValue } : {}) }}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="absolute right-4 top-4 rounded-[var(--tactile-radius-sm)] opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-[var(--tactile-soft)] focus:ring-offset-2 focus:ring-offset-[var(--tactile-l0)] disabled:pointer-events-none">
          <X className="h-4 w-4" />
          <span className="sr-only">Fermer la fenêtre</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </TactileDialogPortal>
  )
})
TactileDialogContent.displayName = DialogPrimitive.Content.displayName

const TactileDialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)} {...props} />
)
TactileDialogHeader.displayName = "TactileDialogHeader"

const TactileDialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)} {...props} />
)
TactileDialogFooter.displayName = "TactileDialogFooter"

const TactileDialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold leading-none tracking-tight text-[var(--tactile-soft)]", className)}
    {...props}
  />
))
TactileDialogTitle.displayName = DialogPrimitive.Title.displayName

const TactileDialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-[var(--tactile-dim)]", className)}
    {...props}
  />
))
TactileDialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  TactileDialog,
  TactileDialogPortal,
  TactileDialogOverlay,
  TactileDialogTrigger,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogFooter,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogClose,
}
export default TactileDialog
