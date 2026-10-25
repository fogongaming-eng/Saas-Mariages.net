'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Activity, CalendarDays, ChartColumn, Crown, ChevronDown, CreditCard, Download, FileText, Inbox, LayoutDashboard, ListChecks, LogOut, Mail, Menu, Settings, Store, Tags, Users, X, Zap,
} from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { signOut } from '@/app/(auth)/actions';
import { cn } from '@/lib/utils';
import { HelpMenu } from '@/components/app/help-menu';

// Menu volontairement court : les entrées principales sont visibles, le reste derrière « Plus ».
const main = [
  { href: '/dashboard', label: 'Accueil', icon: LayoutDashboard, exact: true, badge: 'todo' as const },
  { href: '/dashboard/demandes', label: 'Demandes', icon: Inbox, badge: 'new' as const },
  { href: '/dashboard/emails', label: 'E-mails triés', icon: Mail },
  { href: '/dashboard/profil', label: 'Mon activité', icon: Store },
  { href: '/dashboard/automatisations', label: 'Connexions', icon: Zap },
];
const more = [
  { href: '/dashboard/agenda', label: 'Agenda', icon: CalendarDays },
  { href: '/dashboard/taches', label: 'Tâches', icon: ListChecks },
  { href: '/dashboard/tarifs', label: 'Tarifs et devis', icon: Tags },
  { href: '/dashboard/export', label: 'Exporter mes données', icon: Download },
  { href: '/dashboard/modeles', label: 'Modèles de réponse', icon: FileText },
  { href: '/dashboard/rapports', label: 'Rapports', icon: ChartColumn },
  { href: '/dashboard/equipe', label: 'Équipe', icon: Users },
  { href: '/dashboard/abonnement', label: 'Abonnement', icon: CreditCard },
  { href: '/dashboard/compte', label: 'Compte', icon: Settings },
  { href: '/dashboard/activite', label: 'Journal', icon: Activity },
];

export function Sidebar({ teamName, userLabel, planName, newLeads, todo, usage, localAi = false, supportEmail, isAdmin = false }: {
  teamName: string; userLabel: string; planName: string; newLeads: number; todo: number; usage: { used: number; limit: number }; localAi?: boolean; supportEmail: string; isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  const link = (item: (typeof main)[number] | (typeof more)[number]) => {
    const Icon = item.icon;
    const active = isActive(item.href, 'exact' in item ? item.exact : false);
    return (
      <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
        className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors', active ? 'bg-card text-foreground font-medium shadow-xs ring-1 ring-border' : 'text-muted-foreground hover:bg-card/60 hover:text-foreground')}>
        <Icon className={cn('size-4', active && 'text-primary')} />
        <span className="flex-1">{item.label}</span>
        {'badge' in item && (item.badge === 'todo' ? todo : newLeads) > 0 && <span className="bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 text-[10px] font-semibold">{item.badge === 'todo' ? todo : newLeads}</span>}
      </Link>
    );
  };

  const moreActive = more.some((item) => isActive(item.href));
  const showMore = moreOpen || moreActive;
  const ratio = Math.min(1, usage.used / Math.max(usage.limit, 1));

  return (
    <>
      <div className="bg-background/90 sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 backdrop-blur lg:hidden">
        <Brand href="/dashboard" />
        <div className="flex items-center gap-1">
          <HelpMenu supportEmail={supportEmail} />
          <Button variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</Button>
        </div>
      </div>
      <aside className={cn('bg-sidebar fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r transition-transform lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-16 items-center px-5"><Brand href="/dashboard" /></div>
        <div className="mx-3 mb-4 rounded-lg border bg-card px-3 py-2.5">
          <p className="truncate text-sm font-medium">{teamName}</p>
          <p className="text-muted-foreground text-xs">Forfait {planName}</p>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3" aria-label="Navigation de l’espace">
          <div className="space-y-0.5">{main.map(link)}</div>
          <div>
            <button type="button" onClick={() => setMoreOpen(!showMore)} aria-expanded={showMore}
              className="text-muted-foreground hover:text-foreground flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors">
              <ChevronDown className={cn('size-4 transition-transform', showMore && 'rotate-180')} />
              <span className="flex-1 text-left">Plus</span>
            </button>
            {showMore && <div className="mt-0.5 space-y-0.5">{more.map(link)}</div>}
          </div>
          {isAdmin && <div className="space-y-0.5 border-t pt-4">{link({ href: '/dashboard/fondateur', label: 'Espace fondateur', icon: Crown })}</div>}
        </nav>
        <div className="space-y-3 border-t p-4">
          {localAi && <p className="text-muted-foreground flex items-center gap-2 text-xs"><span className="bg-success size-2 rounded-full" />IA locale · incluse au forfait</p>}
          <div>
            <div className="text-muted-foreground mb-1.5 flex justify-between text-xs"><span>Réponses IA ce mois</span><span className="text-foreground font-medium">{usage.used} / {usage.limit}</span></div>
            <div className="bg-border h-1.5 overflow-hidden rounded-full"><div className={cn('h-full rounded-full', ratio >= 1 ? 'bg-destructive' : ratio > 0.8 ? 'bg-warning' : 'bg-primary')} style={{ width: `${ratio * 100}%` }} /></div>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-secondary text-primary flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{userLabel.charAt(0).toUpperCase()}</span>
            <span className="min-w-0 flex-1 truncate text-sm">{userLabel}</span>
            <HelpMenu supportEmail={supportEmail} align="start" />
            <Button variant="ghost" size="icon" aria-label="Se déconnecter" onClick={async () => { await signOut(); router.push('/'); router.refresh(); }}><LogOut /></Button>
          </div>
        </div>
      </aside>
      {open && <button aria-label="Fermer le menu" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
