'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MailFilter = { key: string; label: string; count: number; href: string; current: boolean; attention?: boolean };

/**
 * Une ligne de chiffres au-dessus de la liste : tous les e-mails, chaque catégorie, puis ceux à vérifier. Chaque chiffre
 * filtre la liste ; un filtre venu d'ailleurs (un jour du calendrier, un mode de tri) s'affiche d'abord, en puce qui se
 * retire. Sur téléphone la ligne défile : le filtre ouvert est amené dans la partie visible.
 */
export function MailFilters({ filters, extra }: {
  filters: MailFilter[];
  extra?: { label: string; count: number; clearHref: string } | null;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = nav.current;
    const active = node?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!node || !active) return;
    const left = active.offsetLeft - node.offsetLeft;
    if (left < node.scrollLeft || left + active.offsetWidth > node.scrollLeft + node.clientWidth) node.scrollLeft = left - 16;
  }, []);
  return (
    <nav ref={nav} aria-label="Catégories d’e-mails" className="-mx-4 min-w-0 overflow-x-auto sm:mx-0">
      {/* La marge vit dans la liste (et non dans la barre qui défile) : elle reste visible au bout du défilement. */}
      <ul className="flex w-max items-center gap-1 px-4 sm:px-0">
        {extra && (
          <li>
            <span className="bg-muted flex h-8 items-center gap-2 whitespace-nowrap rounded-full pr-1.5 pl-3 text-sm">
              {extra.label}{' '}
              <span className="text-muted-foreground tabular-nums">{extra.count.toLocaleString('fr-FR')}</span>
              <Link
                href={extra.clearHref}
                aria-label={`Retirer le filtre « ${extra.label} »`}
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2"
              >
                <X className="size-3.5" aria-hidden />
              </Link>
            </span>
          </li>
        )}
        {filters.map((filter) => (
          <li key={filter.key}>
            <Link
              href={filter.href}
              aria-current={filter.current ? 'page' : undefined}
              className={cn(
                'focus-visible:ring-ring flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-2',
                filter.current ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {filter.attention && filter.count > 0 && <span className="bg-warning size-1.5 rounded-full" aria-hidden />}
              {filter.label}{' '}
              <span className={cn('tabular-nums', filter.current ? 'text-muted-foreground' : 'text-subtle-foreground')}>{filter.count.toLocaleString('fr-FR')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
