'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Crown, LogOut, Menu, Search, Sparkles, X } from 'lucide-react';
import { Brand } from '@/components/brand';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { HelpMenu } from '@/components/app/help-menu';
import { NAVIGATION, SETTINGS, sectionOf, type Counter, type NavItem } from '@/components/app/navigation';
import { SettingsNav } from '@/components/app/settings-nav';
import { signOut } from '@/app/(auth)/actions';
import { cn } from '@/lib/utils';
import type { RecentFeedback } from '@/lib/feedback';

export { NAVIGATION, SETTINGS };

/*
 * Toutes les pages de l'espace sont rattachées au menu (navigation.ts) :
 * '/dashboard', '/dashboard/taches', '/dashboard/rapports', '/dashboard/demandes', '/dashboard/couples', '/dashboard/emails',
 * '/dashboard/agenda', '/dashboard/tarifs', '/dashboard/contrats', '/dashboard/fichiers', '/dashboard/documents',
 * '/dashboard/tableur', '/dashboard/parametres', '/dashboard/profil', '/dashboard/automatisations', '/dashboard/modeles',
 * '/dashboard/equipe', '/dashboard/abonnement', '/dashboard/export', '/dashboard/activite', '/dashboard/compte',
 * '/dashboard/fondateur'.
 */

export type SidebarProps = {
  teamName: string;
  userLabel: string;
  /** Photo du compte Google relié (sinon les initiales). */
  userImage?: string | null;
  planName: string;
  /** Une offre plus complète existe : bouton « Profiter de l'offre ». */
  upgrade?: boolean;
  counters: Record<Counter, number>;
  supportEmail: string;
  isAdmin?: boolean;
  /** Derniers retours envoyés à l'équipe produit, avec la suite donnée. */
  feedback?: RecentFeedback[];
  /** Placé dans la barre du haut sur téléphone (la cloche des indications de l'équipe). */
  mobileExtra?: React.ReactNode;
  /** Réglages sans objet pour la personne connectée (un profil ouvert par QR code n'a pas de compte e-mail). */
  hiddenSettings?: string[];
};

/** Menu de l'espace : six entrées claires, puis Paramètres. Les pages sœurs sont des onglets en haut des pages. */
export function Sidebar({ teamName, userLabel, userImage = null, planName, upgrade = true, counters, supportEmail, isAdmin = false, feedback, mobileExtra = null, hiddenSettings = [] }: SidebarProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const current = sectionOf(pathname);
  // Menu mobile : il se referme dès qu'on change de page.
  useEffect(() => { setOpen(false); }, [pathname]);

  const link = (item: NavItem, active: boolean) => {
    const Icon = item.icon;
    const value = item.counter ? counters[item.counter] : 0;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors',
          active ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {value > 0 && (
          <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums" aria-label={`${value} à traiter`}>
            {value > 99 ? '99+' : value}
          </span>
        )}
      </Link>
    );
  };

  return (
    <>
      <div className="bg-background/90 sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 backdrop-blur lg:hidden">
        <Brand href="/dashboard" />
        <div className="flex items-center gap-1">
          {mobileExtra}
          <HelpMenu supportEmail={supportEmail} recentFeedback={feedback} />
          <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={open}>
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      <aside
        className={cn(
          'bg-sidebar fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r transition-transform lg:z-40 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center px-5"><Brand href="/dashboard" /></div>
        {current === SETTINGS ? (
          // Mode Paramètres : les catégories de réglages remplacent le menu, comme dans ChatGPT.
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3"><SettingsNav pathname={pathname} hidden={hiddenSettings} /></div>
        ) : (
          <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3" aria-label="Navigation de l’espace">
            {/* Une seule recherche, en haut du menu : clients, devis, tâches, prestations et réglages. */}
            <form action="/dashboard/recherche" method="get" role="search" className="relative mb-3">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
              <input
                name="q"
                type="search"
                placeholder="Rechercher…"
                aria-label="Rechercher dans votre espace"
                className="border-input bg-card h-9 w-full rounded-xl border pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </form>
            <div className="space-y-1">{NAVIGATION.map((item) => link(item, current === item))}</div>
            <div className="mt-auto space-y-1 border-t pt-3">
              {link(SETTINGS, false)}
              {isAdmin && link({ href: '/dashboard/fondateur', label: 'Espace fondateur', icon: Crown }, pathname.startsWith('/dashboard/fondateur'))}
            </div>
          </nav>
        )}
        {/* Profil, comme dans les assistants d'IA : photo Google, nom, offre en petit, et l'offre à saisir juste dessous. */}
        <div className="shrink-0 space-y-3 border-t p-3" aria-label="Votre profil">
          <div className="flex items-center gap-2.5 pl-1" title={teamName}>
            <Avatar className="size-9">
              {userImage && <AvatarImage src={userImage} alt="" referrerPolicy="no-referrer" />}
              <AvatarFallback className="bg-muted text-foreground text-xs font-semibold">{initials(userLabel)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-medium">{userLabel}</p>
              <p className="text-muted-foreground truncate text-xs">Offre {planName}</p>
            </div>
            <HelpMenu supportEmail={supportEmail} align="start" recentFeedback={feedback} />
            <Button variant="ghost" size="icon" aria-label="Se déconnecter" onClick={async () => { await signOut(); router.push('/'); router.refresh(); }}><LogOut /></Button>
          </div>
          {upgrade && (
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href="/dashboard/abonnement"><Sparkles className="text-primary" /> Profiter de l’offre</Link>
            </Button>
          )}
        </div>
      </aside>
      {/* Le voile laisse libre la barre du haut : sa croix referme le menu ; il passe devant la pastille « Mise en place ». */}
      {open && <button type="button" aria-label="Fermer le menu" className="fixed inset-x-0 top-14 bottom-0 z-[45] bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}

/** Initiales tirées du nom ou de l'adresse réelle de la personne connectée. */
export function initials(label: string): string {
  const source = label.includes('@') ? label.split('@')[0]!.replace(/[._-]+/g, ' ') : label;
  const parts = source.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : (parts[0] ?? '').slice(0, 2);
  return letters.toUpperCase() || 'A';
}
