'use client';

/** Menu « Besoin d'aide ? » (composant fourni par le fondateur, traduit et branché). */
import { useSyncExternalStore } from 'react';
import { BookIcon, InfoIcon, LifeBuoyIcon, MessageCircleMoreIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const noop = () => () => {};

export function HelpMenu({ supportEmail, align = 'end' }: { supportEmail: string; align?: 'start' | 'center' | 'end' }) {
  const mail = (subject: string) => `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`;
  // Le menu n'existe qu'une fois la page chargée : les identifiants générés par Radix différaient parfois entre
  // le serveur et le navigateur (erreur d'hydratation relevée par le test de parcours). Même bouton, même rendu.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const trigger = (
    <Button aria-label="Ouvrir l’aide" className="rounded-full shadow-none" size="icon" variant="ghost">
      <InfoIcon aria-hidden="true" size={16} />
    </Button>
  );
  if (!mounted) return trigger;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="pb-2" sideOffset={6}>
        <DropdownMenuLabel>Besoin d’aide ?</DropdownMenuLabel>
        <DropdownMenuItem asChild className="cursor-pointer py-1 focus:bg-transparent focus:underline">
          <a href="/dashboard/aide"><BookIcon aria-hidden="true" className="opacity-60" size={16} />Guide d’utilisation</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer py-1 focus:bg-transparent focus:underline">
          <a href={mail('Support Aumatly — un problème')}><LifeBuoyIcon aria-hidden="true" className="opacity-60" size={16} />Support</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer py-1 focus:bg-transparent focus:underline">
          <a href={mail('Aumatly — une question')}><MessageCircleMoreIcon aria-hidden="true" className="opacity-60" size={16} />Nous contacter</a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
