'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { visibleGroups } from '@/components/app/settings-nav';

export type SettingsStatus = { label: string; variant: 'success' | 'warning' | 'muted' };

/**
 * Accueil des Paramètres : toutes les catégories avec l'état réel de chacune. La recherche des réglages vit dans la barre
 * latérale des Paramètres, une seule fois.
 */
export function SettingsHome({ statuses, details, hidden = [] }: { statuses: Record<string, SettingsStatus>; details: Record<string, string>; hidden?: string[] }) {
  const sections = visibleGroups(hidden);
  return (
    <div className="space-y-8">
      {sections.map((section) => (
        <section key={section.label} aria-label={section.label} className="space-y-2">
          <h2 className="text-muted-foreground px-1 text-sm font-medium">{section.label}</h2>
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
