'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronRight, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { searchSettings } from '@/components/app/settings-index';
import { visibleGroups } from '@/components/app/settings-nav';

export type SettingsStatus = { label: string; variant: 'success' | 'warning' | 'muted' };

/** Accueil des Paramètres : une grande recherche des réglages, puis toutes les catégories avec l'état réel de chacune. */
export function SettingsHome({ statuses, details, hidden = [] }: { statuses: Record<string, SettingsStatus>; details: Record<string, string>; hidden?: string[] }) {
  const [query, setQuery] = React.useState('');
  const groups = visibleGroups(hidden);
  const results = query.trim() ? searchSettings(query, groups.flatMap((group) => group.items)) : null;
  const sections = results ? [{ label: results.length ? `${results.length} réglage${results.length > 1 ? 's' : ''}` : 'Aucun réglage ne correspond', items: results }] : groups;
  return (
    <div className="space-y-8">
      <form role="search" onSubmit={(event) => event.preventDefault()} className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher un réglage : mot de passe, Gmail, QR code, offre…"
          aria-label="Rechercher dans les paramètres"
          autoFocus
          className="border-input bg-card h-14 w-full rounded-2xl border pr-4 pl-12 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </form>
      {sections.map((section) => (
        <section key={section.label} aria-label={section.label} className="space-y-2">
          <h2 className="text-muted-foreground px-1 text-xs font-semibold tracking-wide uppercase">{section.label}</h2>
          {section.items.length > 0 && (
            <ul className="bg-card divide-y overflow-hidden rounded-xl border">
              {section.items.map((entry) => {
                const Icon = entry.icon;
                const status = statuses[entry.href];
                return (
                  <li key={entry.href}>
                    <Link href={entry.href} className="hover:bg-muted/60 flex items-center gap-4 px-4 py-4 transition-colors">
                      <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg"><Icon className="size-4" aria-hidden /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{entry.title}</span>
                        <span className="text-muted-foreground block text-xs break-words">{details[entry.href] ?? entry.description}</span>
                      </span>
                      {status && <Badge variant={status.variant} className="hidden shrink-0 sm:inline-flex">{status.label}</Badge>}
                      <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
