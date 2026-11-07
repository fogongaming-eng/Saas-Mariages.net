import {
  CalendarDays, FileSignature, FolderOpen, Inbox, LayoutDashboard, Mail, Settings, type LucideIcon,
} from 'lucide-react';

export type Counter = 'newLeads' | 'mailsToReview' | 'todo' | 'tasks';
export type NavTab = { href: string; label: string };
export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  counter?: Counter;
  /** Pages sœurs, affichées en onglets en haut de chacune d'elles. */
  tabs?: NavTab[];
  /** Autres pages rattachées à cette entrée, sans onglet (fiches de détail, pages ouvertes depuis l'accueil…). */
  also?: string[];
  /** La page d'entrée liste déjà tout : pas d'onglets sur elle. */
  tabsHiddenOnHome?: boolean;
};

/**
 * Le menu : six entrées, une par besoin du prestataire. Les pages sœurs (tâches et rapports de l'accueil, clients des
 * demandes, contrats des devis, documents et tableur des fichiers) sont des onglets en haut de la page.
 */
export const NAVIGATION: NavItem[] = [
  {
    href: '/dashboard', label: 'Accueil', icon: LayoutDashboard, counter: 'todo',
    tabs: [{ href: '/dashboard', label: 'Vue d’ensemble' }, { href: '/dashboard/rapports', label: 'Rapports' }],
    also: ['/dashboard/notifications', '/dashboard/recherche'],
  },
  {
    href: '/dashboard/demandes', label: 'Demandes', icon: Inbox, counter: 'newLeads',
    tabs: [{ href: '/dashboard/demandes', label: 'Demandes' }, { href: '/dashboard/clients', label: 'Clients' }],
  },
  { href: '/dashboard/emails', label: 'E-mails', icon: Mail, counter: 'mailsToReview' },
  {
    href: '/dashboard/agenda', label: 'Agenda', icon: CalendarDays, counter: 'tasks',
    tabs: [{ href: '/dashboard/agenda', label: 'Calendrier' }, { href: '/dashboard/agenda/taches', label: 'Tâches' }],
  },
  {
    href: '/dashboard/tarifs', label: 'Devis et contrats', icon: FileSignature,
    tabs: [{ href: '/dashboard/tarifs', label: 'Tarifs et devis' }, { href: '/dashboard/contrats', label: 'Contrats et paiements' }],
  },
  {
    href: '/dashboard/fichiers', label: 'Fichiers', icon: FolderOpen,
    tabs: [{ href: '/dashboard/fichiers', label: 'Drive' }, { href: '/dashboard/documents', label: 'Documents' }, { href: '/dashboard/tableur', label: 'Tableaux' }],
  },
];

/** Tous les réglages au même endroit : une entrée « Paramètres » et ses onglets. */
export const SETTINGS: NavItem = {
  href: '/dashboard/parametres', label: 'Paramètres', icon: Settings, tabsHiddenOnHome: true,
  tabs: [
    { href: '/dashboard/parametres', label: 'Tous les réglages' },
    { href: '/dashboard/profil', label: 'Mon activité' },
    { href: '/dashboard/automatisations', label: 'Connexions' },
    { href: '/dashboard/modeles', label: 'Modèles de réponse' },
    { href: '/dashboard/equipe', label: 'Profils' },
    { href: '/dashboard/abonnement', label: 'Abonnement' },
    { href: '/dashboard/export', label: 'Mes données' },
    { href: '/dashboard/activite', label: 'Journal' },
    { href: '/dashboard/compte', label: 'Compte' },
  ],
  also: ['/dashboard/parametres/ia', '/dashboard/aide'],
};

const EXACT = new Set(['/dashboard', '/dashboard/parametres']);

/** Une page correspond-elle à ce lien ? Exacte pour l'accueil et la vue des réglages, sinon page et ses sous-pages. */
export function matches(pathname: string, href: string): boolean {
  return EXACT.has(href) ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** L'entrée du menu (ou « Paramètres ») à laquelle appartient la page ouverte. */
export function sectionOf(pathname: string): NavItem | null {
  for (const item of [...NAVIGATION, SETTINGS]) {
    const links = [item.href, ...(item.tabs ?? []).map((tab) => tab.href), ...(item.also ?? [])];
    if (links.some((href) => matches(pathname, href))) return item;
  }
  return null;
}
