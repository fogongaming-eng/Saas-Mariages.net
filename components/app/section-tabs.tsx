'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SETTINGS, matches, sectionOf } from '@/components/app/navigation';
import { cn } from '@/lib/utils';

/**
 * Onglets des pages sœurs (par exemple Drive, Documents et Tableur dans « Fichiers ») : affichés en haut de chacune
 * d'elles, ils remplacent les liens séparés du menu. Sur téléphone, ils défilent horizontalement sans élargir la page.
 */
export function SectionTabs() {
  const pathname = usePathname() ?? '';
  const section = sectionOf(pathname);
  const tabs = section?.tabs ?? [];
  // Paramètres : leurs catégories sont dans la barre latérale (mode Paramètres), pas en onglets.
  if (section === SETTINGS || tabs.length < 2 || (section?.tabsHiddenOnHome && pathname === section.href)) return null;
  // L'onglet le plus précis gagne (« Tous les réglages » ne s'allume que sur sa propre page).
  const active = tabs.filter((tab) => matches(pathname, tab.href)).sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <nav aria-label={section!.label} className="-mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
      <div className="flex w-max gap-1 rounded-xl border bg-card p-1 sm:w-auto sm:max-w-full sm:flex-wrap">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab === active ? 'page' : undefined}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
              tab === active ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
