'use client';

import * as React from 'react';
import Link from 'next/link';
import { ExternalLink, Loader2, Pencil, PenLine, Trash2 } from 'lucide-react';

import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { DriveKindIcon } from '@/components/app/drive-thumb';
import { KIND_LABELS, formatSize } from '@/lib/drive/galaxy';
import { driveHref, editorHref, previewable } from '@/lib/drive/preview';
import { authorLabel } from '@/lib/drive/sort';
import type { DriveIndexItem } from '@/lib/drive/types';

const dateTime = (value: string | null) => value
  ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  : null;

/** PDF (ou fichier Google exporté en PDF) lu par Aumatly, affiché depuis un objet local : rien à ouvrir chez Google. */
function PdfPreview({ item }: { item: DriveIndexItem }) {
  const [state, setState] = React.useState<{ url?: string; error?: string }>({});
  React.useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setState({});
    fetch(`/api/drive/apercu/${encodeURIComponent(item.googleId)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.text()).slice(0, 200) || 'Aperçu indisponible.');
        if (!response.headers.get('content-type')?.includes('pdf')) throw new Error('Aperçu indisponible : rechargez la page.');
        return response.arrayBuffer();
      })
      .then((buffer) => {
        url = URL.createObjectURL(new Blob([buffer], { type: 'application/pdf' }));
        setState({ url });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setState({ error: caught instanceof Error ? caught.message : 'Aperçu indisponible.' });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.googleId]);

  if (state.error) return <PreviewMessage item={item} message={state.error} />;
  if (!state.url) {
    return (
      <div className="flex h-[55vh] items-center justify-center gap-2 rounded-xl border border-border bg-black/30 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Préparation de l’aperçu…
      </div>
    );
  }
  return <iframe src={state.url} title={`Aperçu de ${item.name}`} className="h-[60vh] w-full rounded-xl border border-border bg-paper" />;
}

function PreviewMessage({ item, message }: { item: DriveIndexItem; message: string }) {
  return (
    <div className="flex h-56 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-black/30 px-6 text-center">
      <DriveKindIcon kind={item.kind} className="size-12" />
      <p className="text-sm text-foreground/80">{message}</p>
    </div>
  );
}

function ImagePreview({ item }: { item: DriveIndexItem }) {
  const [failed, setFailed] = React.useState(false);
  if (failed) return <PreviewMessage item={item} message="Aperçu indisponible pour ce fichier : ouvrez-le dans Drive." />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/drive/miniature/${encodeURIComponent(item.googleId)}?taille=grande`}
      alt={`Aperçu de ${item.name}`}
      onError={() => setFailed(true)}
      className="max-h-[60vh] w-full rounded-xl border border-border bg-black/30 object-contain"
    />
  );
}

/** Fiche d'un fichier : son aperçu (PDF, photo, miniature), qui l'a fait et quand, et où l'ouvrir. */
export function DrivePreviewDialog({ item, onClose, onRename, onDelete }: {
  item: DriveIndexItem | null;
  onClose: () => void;
  onRename: (item: DriveIndexItem) => void;
  onDelete: (item: DriveIndexItem) => void;
}) {
  const editor = item ? editorHref(item) : null;
  return (
    <TactileDialog open={item !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <TactileDialogContent className="w-[calc(100vw-2rem)] max-w-3xl space-y-4 p-4 sm:p-6">
        {item && (
          <>
            <TactileDialogHeader className="pr-8 text-left">
              <TactileDialogTitle className="flex items-center gap-2 text-base leading-snug break-words">
                <DriveKindIcon kind={item.kind} className="size-5 shrink-0" />
                <span className="min-w-0">{item.name}</span>
              </TactileDialogTitle>
              <TactileDialogDescription className="text-left">
                {`${[KIND_LABELS[item.kind] ?? 'Fichier', item.size ? formatSize(item.size) : null].filter(Boolean).join(', ')}. Propriétaire : ${authorLabel(item)}`}
                {item.modifiedAt ? <><br />Modifié le {dateTime(item.modifiedAt)}{item.modifiedBy ? ` par ${item.modifiedBy}` : ''}</> : null}
              </TactileDialogDescription>
            </TactileDialogHeader>

            {previewable(item.mimeType)
              ? <PdfPreview item={item} />
              : item.hasThumbnail
                ? <ImagePreview item={item} />
                : <PreviewMessage item={item} message="Pas d’aperçu pour ce type de fichier : ouvrez-le dans Drive." />}

            <div className="flex flex-wrap items-center gap-2">
              {editor && (
                <Link href={editor} className="inline-flex items-center gap-2 rounded-lg bg-[var(--tactile-blue)] px-3 py-2 text-sm font-medium text-foreground hover:opacity-90">
                  <PenLine className="size-4" aria-hidden /> Modifier dans Aumatly
                </Link>
              )}
              <a href={driveHref(item)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-foreground hover:bg-primary/90/10">
                <ExternalLink className="size-4" aria-hidden /> Ouvrir dans Drive
              </a>
              <span className="flex-1" />
              <button type="button" onClick={() => onRename(item)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-foreground/80 hover:bg-primary/90/10 hover:text-foreground">
                <Pencil className="size-4" aria-hidden /> Renommer
              </button>
              <button type="button" onClick={() => onDelete(item)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-foreground/80 hover:bg-red-500/20 hover:text-red-200">
                <Trash2 className="size-4" aria-hidden /> Supprimer
              </button>
            </div>
          </>
        )}
      </TactileDialogContent>
    </TactileDialog>
  );
}
