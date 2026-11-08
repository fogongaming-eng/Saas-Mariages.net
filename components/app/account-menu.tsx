'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { CreditCard, LifeBuoy, LogOut, MessageSquarePlus, UserRound } from 'lucide-react';
import { signOut } from '@/app/(auth)/actions';
import { FeedbackDialog } from '@/components/app/feedback-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { RecentFeedback } from '@/lib/feedback';

const noop = () => () => {};
const item = 'flex items-center gap-2.5';
const icon = 'size-4 opacity-70';

/** Initiales tirées du nom ou de l'adresse réelle de la personne connectée. */
export function initials(label: string): string {
  const source = label.includes('@') ? label.split('@')[0]!.replace(/[._-]+/g, ' ') : label;
  const parts = source.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : (parts[0] ?? '').slice(0, 2);
  return letters.toUpperCase() || 'A';
}

/**
 * Le compte, en haut à droite : la photo Google (ou les initiales), puis compte, abonnement, aide et déconnexion.
 * Un profil de l'équipe ouvert par QR code n'a pas de compte e-mail : ni « Compte », ni adresse, ni retour produit.
 */
export function AccountMenu({
  userLabel,
  userEmail = null,
  userImage = null,
  planName,
  recentFeedback,
  hideAccount = false,
}: {
  userLabel: string;
  userEmail?: string | null;
  userImage?: string | null;
  planName: string;
  recentFeedback?: RecentFeedback[];
  hideAccount?: boolean;
}) {
  const router = useRouter();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Le menu n'existe qu'une fois la page chargée : les identifiants générés par Radix peuvent différer entre le serveur
  // et le navigateur. Même bouton, même rendu avant et après.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const feedback = hideAccount ? undefined : recentFeedback;

  const trigger = (
    <button
      type="button"
      aria-label="Votre compte"
      className="focus-visible:ring-ring rounded-full transition-opacity duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
    >
      <Avatar className="size-8">
        {userImage && <AvatarImage src={userImage} alt="" referrerPolicy="no-referrer" />}
        <AvatarFallback className="bg-muted text-foreground text-xs font-semibold">{initials(userLabel)}</AvatarFallback>
      </Avatar>
    </button>
  );
  if (!mounted) return trigger;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-64">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-medium">{userLabel}</span>
            {userEmail && !hideAccount && userEmail !== userLabel && (
              <span className="text-muted-foreground block truncate text-xs">{userEmail}</span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {!hideAccount && (
            <DropdownMenuItem asChild>
              <Link href="/dashboard/compte" className={item}>
                <UserRound aria-hidden className={icon} />
                Compte
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href="/dashboard/abonnement" className={item}>
              <CreditCard aria-hidden className={icon} />
              <span className="flex-1">Abonnement</span>
              <span className="text-muted-foreground text-xs">{planName}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/dashboard/aide" className={item}>
              <LifeBuoy aria-hidden className={icon} />
              Aide et support
            </Link>
          </DropdownMenuItem>
          {feedback && (
            <DropdownMenuItem className={item} onSelect={() => setFeedbackOpen(true)}>
              <MessageSquarePlus aria-hidden className={icon} />
              Une idée ? Un souci ?
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className={item}
            onSelect={async () => {
              await signOut();
              router.push('/');
              router.refresh();
            }}
          >
            <LogOut aria-hidden className={icon} />
            Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {feedback && <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} recent={feedback} />}
    </>
  );
}
