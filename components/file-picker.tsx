'use client';

import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, Loader2, Upload } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Sélecteurs de fichier au style de l'application : le bouton natif du navigateur change de
// langue et d'apparence selon le système (« Choose File… »), celui-ci reste en français partout.

type Common = { name: string; accept: string; required?: boolean };

const fileName = (event: ChangeEvent<HTMLInputElement>) => event.currentTarget.files?.[0]?.name ?? null;

/** Bouton qui ouvre le choix du fichier et peut envoyer le formulaire dès qu'un fichier est choisi. */
export function FilePickerButton({ name, accept, required, label, pending, pendingLabel = 'Envoi…', autoSubmit = false }: Common & {
  label: string; pending?: boolean; pendingLabel?: string; autoSubmit?: boolean;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer focus-within:ring-ring/50 focus-within:ring-[3px]', pending && 'pointer-events-none opacity-60')}>
      {pending ? <Loader2 className="animate-spin" /> : <Upload />}
      <span className="max-w-60 truncate">{pending ? pendingLabel : !autoSubmit && chosen ? chosen : label}</span>
      <input
        type="file" name={name} accept={accept} required={required} className="sr-only" disabled={pending}
        onChange={(event) => {
          setChosen(fileName(event));
          if (autoSubmit && event.currentTarget.files?.length) event.currentTarget.form?.requestSubmit();
        }}
      />
    </label>
  );
}

/** Zone où déposer un fichier (glisser-déposer ou clic), avec le nom du fichier choisi. */
export function FileDropzone({ name, accept, required, title, hint }: Common & { title: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setOver(false);
    const files = event.dataTransfer.files;
    if (input.current && files.length) {
      input.current.files = files;
      setChosen(files[0].name);
    }
  };
  return (
    <label
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn('hover:border-primary focus-within:ring-ring/50 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm focus-within:ring-[3px]', over && 'border-primary bg-primary/5')}
    >
      <FileUp className="text-primary size-6" />
      <span className="font-medium">{chosen ?? title}</span>
      <span className="text-muted-foreground text-xs">{chosen ? 'Fichier prêt : cliquez sur Importer, ou choisissez-en un autre.' : hint}</span>
      <input ref={input} type="file" name={name} accept={accept} required={required} className="sr-only" onChange={(event) => setChosen(fileName(event))} />
    </label>
  );
}
