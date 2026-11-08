'use client';

import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { LayoutList } from 'lucide-react';
import { Button } from '@/components/ui/button';
import TactileSheet from '@/components/ui/tactile-sheet';

/** « Tous les tableaux » : la liste (recherche, « + Nouveau tableau », propositions) s'ouvre sur le côté, le tableur reste. */
export function TablesPicker({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <LayoutList aria-hidden /> Tous les tableaux
      </Button>
      <TactileSheet open={open} onOpenChange={setOpen} className="flex w-full max-w-[560px] flex-col" aria-describedby={undefined}>
        <div className="border-b px-6 pt-6 pr-14 pb-4">
          <DialogPrimitive.Title className="text-lg font-semibold">Tous les tableaux</DialogPrimitive.Title>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </TactileSheet>
    </>
  );
}
