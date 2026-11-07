'use client';

import { usePathname } from 'next/navigation';

/** Pages affichées en grand (l'espace des tâches) : toute la largeur et toute la hauteur sous la barre du haut. */
const FULL_BLEED = [/^\/dashboard\/agenda\/taches(?:\/|$)/];

export function isFullBleed(pathname: string) {
  return FULL_BLEED.some((pattern) => pattern.test(pathname));
}

/** Cadre du contenu : centré et aéré d'ordinaire, plein écran pour les espaces de travail. */
export function MainFrame({ top, children }: { top: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  if (isFullBleed(pathname)) {
    return (
      <main className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:h-[calc(100dvh-3.5rem)]">
        <div className="px-4 pt-4 sm:px-6 [&>nav]:mb-0 [&>*:last-child]:mb-3">{top}</div>
        <div className="min-h-0 flex-1">{children}</div>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10">
      {top}
      {children}
    </main>
  );
}
