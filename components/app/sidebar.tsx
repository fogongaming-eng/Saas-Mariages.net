'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity, CalendarDays, ChartColumn, ChevronDown, CreditCard, Crown, Download, FileSignature, FileSpreadsheet,
  FileText, FolderOpen, Heart, Inbox, LayoutDashboard, ListChecks, LogOut, Mail, Menu, Settings, Store, Tags, Users, X, Zap,
  type LucideIcon,
} from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { HelpMenu } from '@/components/app/help-menu';
import { signOut } from '@/app/(auth)/actions';
import { cn } from '@/lib/utils';
import type { RecentFeedback } from '@/lib/feedback';

type Counter = 'newLeads' | 'mailsToReview' | 'todo';
type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean; counter?: Counter };
type NavGroup = { group: string; items: NavItem[] };

/** Les pôles d'action de la charte : pilotage, relation couple, production, business. Les réglages restent en bas. */
export const NAVIGATION: NavGroup[] = [
  {
    group: 'Pilotage',
    items: [
      { href: '/dashboard', label: 'Accueil', icon: LayoutDashboard, exact: true, counter: 'todo' },
      { href: '/dashboard/agenda', label: 'Agenda', icon: CalendarDays },
      { href: '/dashboard/taches', label: 'Tâches', icon: ListChecks },
      { href: '/dashboard/rapports', label: 'Rapports', icon: ChartColumn },
    ],
  },
  {
    group: 'Relation couple',
    items: [
      { href: '/dashboard/demandes', label: 'Demandes', icon: Inbox, counter: 'newLeads' },
      { href: '/dashboard/couples', label: 'Couples', icon: Heart },
      { href: '/dashboard/emails', label: 'E-mails triés', icon: Mail, counter: 'mailsToReview' },
      { href: '/dashboard/modeles', label: 'Modèles de réponse', icon: FileText },
    ],
  },
  {
    group: 'Production',
    items: [
      { href: '/dashboard/fichiers', label: 'Fichiers Drive', icon: FolderOpen },
      { href: '/dashboard/documents', label: 'Documents', icon: FileText },
      { href: '/dashboard/tableur', label: 'Tableur', icon: FileSpreadsheet },
      { href: '/dashboard/contrats', label: 'Contrats et paiements', icon: FileSignature },
    ],
  },
  {
    group: 'Business',
    items: [
      { href: '/dashboard/tarifs', label: 'Tarifs et devis', icon: Tags },
      { href: '/dashboard/profil', label: 'Mon activité', icon: Store },
    ],
  },
];

export const SETTINGS: NavItem[] = [
  { href: '/dashboard/automatisations', label: 'Connexions', icon: Zap },
  { href: '/dashboard/equipe', label: 'Équipe', icon: Users },
  { href: '/dashboard/abonnement', label: 'Abonnement', icon: CreditCard },
  { href: '/dashboard/export', label: 'Exporter mes données', icon: Download },
  { href: '/dashboard/activite', label: 'Journal', icon: Activity },
  { href: '/dashboard/compte', label: 'Compte', icon: Settings },
];

export type SidebarProps = {
  teamName: string;
  userLabel: string;
  planName: string;
  counters: Record<Counter, number>;
  usage: { used: number; limit: number };
  localAi?: boolean;
  supportEmail: string;
  isAdmin?: boolean;
  /** Derniers retours envoyés à l'équipe produit, avec la suite donnée. */
  feedback?: RecentFeedback[];
};

export function Sidebar({ teamName, userLabel, planName, counters, usage, localAi = false, supportEmail, isAdmin = false, feedback }: SidebarProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const settingsActive = SETTINGS.some(isActive);
  const [settingsOpen, setSettingsOpen] = useState(settingsActive);
  useEffect(() => { if (settingsActive) setSettingsOpen(true); }, [settingsActive]);
  // Menu mobile : il se referme dès qu'on change de page.
  useEffect(() => { setOpen(false); }, [pathname]);

  const ratio = Math.min(1, usage.used / Math.max(usage.limit, 1));

  const link = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item);
    const value = item.counter ? counters[item.counter] : 0;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors',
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
          <HelpMenu supportEmail={supportEmail} recentFeedback={feedback} />
          <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={open}>
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      <aside
        className={cn(
          'bg-sidebar fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r transition-transform lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center px-5"><Brand href="/dashboard" /></div>
        <div className="mx-3 mb-3 rounded-xl border bg-card px-3 py-2.5">
          <p className="truncate text-sm font-medium">{teamName}</p>
          <p className="text-muted-foreground text-xs">Forfait {planName}</p>
        </div>
        <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-3" aria-label="Navigation de l’espace">
          {NAVIGATION.map((section) => (
            <div key={section.group}>
              <p className="text-muted-foreground mb-1.5 px-3 text-[11px] font-medium tracking-wider uppercase">{section.group}</p>
              <div className="space-y-0.5">{section.items.map(link)}</div>
            </div>
          ))}
          <div>
            <button
              type="button"
              onClick={() => setSettingsOpen(!settingsOpen)}
              aria-expanded={settingsOpen}
              className="text-muted-foreground hover:text-foreground flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors"
            >
              <Settings className="size-4" aria-hidden />
              <span className="flex-1 text-left">Réglages</span>
              <ChevronDown className={cn('size-4 transition-transform', settingsOpen && 'rotate-180')} aria-hidden />
            </button>
            {settingsOpen && <div className="mt-0.5 space-y-0.5">{SETTINGS.map(link)}</div>}
          </div>
          {isAdmin && <div className="space-y-0.5 border-t pt-4">{link({ href: '/dashboard/fondateur', label: 'Espace fondateur', icon: Crown })}</div>}
        </nav>
        <div className="shrink-0 space-y-3 border-t p-4">
          {localAi && <p className="text-muted-foreground flex items-center gap-2 text-xs"><span className="bg-success size-2 rounded-full" />IA locale · incluse au forfait</p>}
          <div>
            <div className="text-muted-foreground mb-1.5 flex justify-between text-xs"><span>Réponses IA ce mois</span><span className="text-foreground font-medium tabular-nums">{usage.used} / {usage.limit}</span></div>
            <div className="bg-border h-1.5 overflow-hidden rounded-full">
              <div className={cn('h-full rounded-full', ratio >= 1 ? 'bg-destructive' : ratio > 0.8 ? 'bg-warning' : 'bg-primary')} style={{ width: `${ratio * 100}%` }} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-muted text-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{initials(userLabel)}</span>
            <span className="min-w-0 flex-1 truncate text-sm">{userLabel}</span>
            <HelpMenu supportEmail={supportEmail} align="start" recentFeedback={feedback} />
            <Button variant="ghost" size="icon" aria-label="Se déconnecter" onClick={async () => { await signOut(); router.push('/'); router.refresh(); }}><LogOut /></Button>
          </div>
        </div>
      </aside>
      {open && <button type="button" aria-label="Fermer le menu" className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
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
