"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

interface TactileSheetProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Tiroir latéral L3 (TactileSheet — 580px).
 * Se déploie depuis la droite au clic sur une carte/ligne, sans quitter la page.
 * Conformément à ERGONOMIE.md §1 Structure Spatiale.
 */
const TactileSheet = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  TactileSheetProps
>(({ open = true, onOpenChange, children, className, ...props }, ref) => (
  <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm",
          "data-[state=open]:animate-in data-[state=closed]:animate-out",
          "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
        )}
      />
      {/* Au-dessus du voile flouté (z-50) : sans cela, le tiroir passait dessous et son contenu était illisible. */}
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "fixed right-0 top-0 z-[60] h-full w-[580px] max-w-full bg-[#121214] border border-[#292929] shadow-2xl",
          "data-[state=open]:animate-in data-[state=closed]:animate-out",
          "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="absolute right-4 top-4 rounded-[var(--tactile-radius-sm)] opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-[var(--tactile-soft)] focus:ring-offset-2"
          aria-label="Fermer"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Fermer</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
));
TactileSheet.displayName = "TactileSheet";

export default TactileSheet;
