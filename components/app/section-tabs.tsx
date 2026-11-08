'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SETTINGS, matches, sectionOf } from '@/components/app/navigation';
import { cn } from '@/lib/utils';

/**
 * Onglets des pages sœurs (par exemple Drive et Documents dans « Fichiers ») : texte souligné en haut de chacune d'elles,
 * sans cadre. Sur téléphone, ils défilent horizontalement sans élargir la page.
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
      <div className="border-border-subtle flex w-max min-w-full gap-6 border-b">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab === active ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 pt-1 pb-2.5 text-sm whitespace-nowrap transition-colors duration-150',
              tab === active ? 'border-foreground text-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
