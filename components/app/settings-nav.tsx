'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Search } from 'lucide-react';
import { matches } from '@/components/app/navigation';
import { SETTINGS_GROUPS, searchSettings, type SettingsEntry } from '@/components/app/settings-index';
import { cn } from '@/lib/utils';

/** Réglages visibles selon la personne connectée (un profil ouvert par QR code n'a pas de compte e-mail à régler). */
export function visibleGroups(hidden: string[] = []) {
  return SETTINGS_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => !hidden.includes(item.href)) })).filter((group) => group.items.length);
}

/**
 * Mode Paramètres, comme dans ChatGPT : la barre latérale remplace le menu par les catégories de réglages, avec la
 * recherche des réglages en haut et un retour vers l'espace.
 */
export function SettingsNav({ pathname, hidden = [] }: { pathname: string; hidden?: string[] }) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const groups = visibleGroups(hidden);
  const all = groups.flatMap((group) => group.items);
  const results = query.trim() ? searchSettings(query, all) : null;
  const active = (entry: SettingsEntry) => matches(pathname, entry.href);
  const item = (entry: SettingsEntry) => {
    const Icon = entry.icon;
    return (
      <Link
        key={entry.href}
        href={entry.href}
        aria-current={active(entry) ? 'page' : undefined}
        className={cn(
          'flex min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors',
          active(entry) ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{entry.title}</span>
      </Link>
    );
  };
  return (
    <div className="space-y-4" data-mode="parametres">
      <Link href="/dashboard" className="text-muted-foreground hover:text-foreground flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors">
        <ArrowLeft className="size-4" aria-hidden /> Retour à l’espace
      </Link>
      <div className="space-y-2 px-1">
        <p className="px-2 text-lg font-semibold">Paramètres</p>
        <form
          role="search"
          onSubmit={(event) => { event.preventDefault(); if (results?.[0]) { router.push(results[0].href); setQuery(''); } }}
          className="relative"
        >
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un réglage"
            aria-label="Rechercher un réglage"
            className="border-input bg-card h-9 w-full rounded-xl border pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </form>
      </div>
      <nav aria-label="Paramètres" className="space-y-4">
        {results ? (
          results.length
            ? <div className="space-y-0.5">{results.map(item)}</div>
            : <p className="text-muted-foreground px-3 text-sm">Aucun réglage ne correspond.</p>
        ) : groups.map((group) => (
          <div key={group.label} className="space-y-0.5">
            <p className="text-muted-foreground px-3 pb-1 text-[11px] font-semibold tracking-wide uppercase">{group.label}</p>
            {group.items.map(item)}
          </div>
        ))}
      </nav>
    </div>
  );
}
