'use client';

/** Menu « Besoin d\'aide ? » (composant fourni par le fondateur, traduit et branché). */
import { useSyncExternalStore } from 'react';
import { BookIcon, InfoIcon, LifeBuoyIcon, MessageCircleMoreIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const noop = () => () => {};

export function HelpMenu({
  supportEmail,
  align = 'end',
}: {
  supportEmail: string;
  align?: 'start' | 'center' | 'end';
}) {
  const mail = (subject: string) =>
    `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`;
  // Le menu n'existe qu'une fois la page chargée : les identifiants générés par Radix différaient parfois entre
  // le serveur et le navigateur (erreur d'hydratation relevée par le test de parcours). Même bouton, même rendu.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const trigger = (
    <Button
      aria-label="Ouvrir l’aide"
      className="rounded-2xl shadow-none"
      size="icon"
      variant="ghost"
    >
      <InfoIcon aria-hidden="true" size={16} />
    </Button>
  );
  if (!mounted) return trigger;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="bg-card rounded-2xl p-6 shadow-lg ring-1 ring-ring"
        sideOffset={6}
      >
        <DropdownMenuLabel className="text-foreground text-lg font-semibold mb-4">
          Besoin d’aide ?
        </DropdownMenuLabel>
        <DropdownMenuItem
          asChild
          className="flex items-center gap-3 py-3 rounded-lg text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <a href="/dashboard/aide" className="flex items-center gap-3">
            <BookIcon aria-hidden="true" className="opacity-60" size={16} />
            Guide d’utilisation
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          asChild
          className="flex items-center gap-3 py-3 rounded-lg text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <a href={mail('Support Aumatly — un problème')} className="flex items-center gap-3">
            <LifeBuoyIcon aria-hidden="true" className="opacity-60" size={16} />
            Support
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          asChild
          className="flex items-center gap-3 py-3 rounded-lg text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <a href={mail('Aumatly — une question')} className="flex items-center gap-3">
            <MessageCircleMoreIcon aria-hidden="true" className="opacity-60" size={16} />
            Nous contacter
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
