import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * Ligne de liste commune (demandes, tableaux, fichiers, tâches) : 56 px au moins, toute la ligne ouvre le détail
 * (`href` : une page ; `onSelect` : un panneau sur place). Les actions restent hors du lien : révélées au survol et au
 * clavier, toujours visibles sur écran tactile. `id` nomme la ligne par son titre (lecteurs d'écran, tests).
 */
export function ListRow({
  href,
  onSelect,
  id,
  title,
  meta,
  leading,
  trailing,
  actions,
  className,
}: {
  href?: string;
  onSelect?: () => void;
  id?: string;
  title: string;
  meta?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const titleId = id ? `${id}-titre` : undefined;
  const target =
    'focus-visible:after:ring-ring min-w-0 flex-1 py-2.5 text-left outline-none after:absolute after:inset-0 after:content-[""] focus-visible:after:ring-2 focus-visible:after:ring-inset';
  const content = (
    <>
      <span id={titleId} className="block truncate text-sm font-medium">{title}</span>
      {meta && <span className="text-muted-foreground mt-0.5 block truncate text-xs">{meta}</span>}
    </>
  );
  return (
    <li
      aria-labelledby={titleId}
      className={cn(
        'group hover:bg-muted/50 focus-within:bg-muted/50 relative flex min-h-14 items-center gap-3 px-4 transition-colors duration-150',
        className,
      )}
    >
      {leading && <span className="relative z-10 flex shrink-0 items-center">{leading}</span>}
      {href ? (
        <Link href={href} className={target}>{content}</Link>
      ) : (
        <button type="button" onClick={onSelect} className={target}>{content}</button>
      )}
      {trailing && <span className="text-muted-foreground shrink-0 text-sm">{trailing}</span>}
      {actions && (
        <span className="relative z-10 flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {actions}
        </span>
      )}
    </li>
  );
}
