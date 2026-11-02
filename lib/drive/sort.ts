// Tri des fichiers (pur, partagé par le serveur et la page) : les dossiers d'abord, comme dans Google Drive.
import type { DriveIndexItem } from '@/lib/drive/types';

export const DRIVE_SORTS = ['nom', 'date', 'taille', 'auteur'] as const;
export type DriveSort = (typeof DRIVE_SORTS)[number];
export const SORT_LABELS: Record<DriveSort, string> = {
  nom: 'Nom',
  date: 'Date de modification',
  taille: 'Taille',
  auteur: 'Auteur',
};

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** Auteur affiché : « Vous » pour vos fichiers, sinon le propriétaire que donne Google, « — » s'il n'en donne pas. */
export function authorLabel(item: Pick<DriveIndexItem, 'ownedByMe' | 'ownerName'>): string {
  if (item.ownedByMe) return 'Vous';
  return item.ownerName?.trim() || '—';
}

type Item = Pick<DriveIndexItem, 'name' | 'kind' | 'modifiedAt' | 'size' | 'ownedByMe' | 'ownerName'>;

const byName = (a: Item, b: Item) => collator.compare(a.name, b.name);
const COMPARE: Record<DriveSort, (a: Item, b: Item) => number> = {
  nom: byName,
  // Le plus récent d'abord ; sans date, à la fin.
  date: (a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? '') || byName(a, b),
  // Le plus lourd d'abord ; poids inconnu (fichier Google), à la fin.
  taille: (a, b) => (b.size ?? -1) - (a.size ?? -1) || byName(a, b),
  // Vos fichiers, puis chaque propriétaire de A à Z, puis les fichiers sans propriétaire connu.
  auteur: (a, b) => {
    const left = authorLabel(a);
    const right = authorLabel(b);
    if (left === right) return byName(a, b);
    const rank = (label: string) => (label === 'Vous' ? 0 : label === '—' ? 2 : 1);
    return rank(left) - rank(right) || collator.compare(left, right);
  },
};

export function sortDriveItems<T extends Item>(items: T[], sort: DriveSort): T[] {
  return [...items].sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || COMPARE[sort](a, b));
}

export function isDriveSort(value: unknown): value is DriveSort {
  return typeof value === 'string' && (DRIVE_SORTS as readonly string[]).includes(value);
}
