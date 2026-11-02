'use client';

import * as React from 'react';
import { File as FileIcon, FileSpreadsheet, FileText, Film, Folder, Image as ImageIcon, Presentation } from 'lucide-react';

import { kindColor } from '@/lib/drive/galaxy';
import { cn } from '@/lib/utils';
import type { DriveIndexItem } from '@/lib/drive/types';

const ICONS: Record<string, typeof FileIcon> = {
  folder: Folder, doc: FileText, pdf: FileText, sheet: FileSpreadsheet, slides: Presentation, image: ImageIcon, video: Film,
};

/** Icône d'une sorte de fichier, à la couleur de sa sorte (la même que dans la galaxie). */
export function DriveKindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = ICONS[kind] ?? FileIcon;
  return <Icon className={cn('size-5', className)} style={{ color: kindColor(kind) }} aria-hidden />;
}

/** Miniature du fichier (servie par Aumatly), ou son icône quand Google n'en fournit pas. */
export function DriveThumb({ item, className, iconClassName }: { item: DriveIndexItem; className?: string; iconClassName?: string }) {
  const [failed, setFailed] = React.useState(false);
  if (item.hasThumbnail && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/drive/miniature/${encodeURIComponent(item.googleId)}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('h-full w-full object-cover', className)}
      />
    );
  }
  return (
    <span
      className={cn('flex h-full w-full items-center justify-center', className)}
      style={{ background: `color-mix(in srgb, ${kindColor(item.kind)} 12%, transparent)` }}
    >
      <DriveKindIcon kind={item.kind} className={iconClassName} />
    </span>
  );
}
