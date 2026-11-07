'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { Loader2, LogOut, QrCode, RefreshCw, UserPlus } from 'lucide-react';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SubmitButton } from '@/components/submit-button';
import type { ActionState } from '@/lib/auth/middleware';
import { inviteTeamMember, removeTeamMember } from '@/app/(auth)/actions';
import {
  createLoginCodeAction, createProfileAction, removeProfileAction, setMemberJobAction, signOutDevicesAction,
  type JobState, type LoginCode, type ProfileState,
} from './actions';

export function InviteForm({ disabled }: { disabled: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(inviteTeamMember, {});
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <div className="space-y-1.5"><Label htmlFor="email">E-mail</Label><Input id="email" name="email" type="email" required disabled={disabled} placeholder="collaborateur@exemple.fr" /></div>
        <div className="space-y-1.5"><Label htmlFor="role">Rôle</Label><Select id="role" name="role" defaultValue="member" disabled={disabled}><option value="member">Membre</option><option value="owner">Propriétaire</option></Select></div>
      </div>
      {state.error && <p className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p className="text-success text-sm break-all">{state.success}</p>}
      <SubmitButton disabled={disabled}><UserPlus /> Inviter</SubmitButton>
    </form>
  );
}

export function RemoveMemberButton({ memberId }: { memberId: number }) {
  const [state, action] = useActionState<ActionState, FormData>(removeTeamMember, {});
  return (
    <form action={action} className="text-right">
      <input type="hidden" name="memberId" value={memberId} />
      <Button size="sm" variant="ghost" type="submit">Retirer</Button>
      {state.error && <p className="text-destructive text-xs">{state.error}</p>}
    </form>
  );
}

/** Métier d'un membre, modifiable par un propriétaire (suggestions courantes, texte libre). */
export function MemberJobForm({ userId, job, name }: { userId: number; job: string | null; name: string }) {
  const [state, action] = useActionState<JobState, FormData>(setMemberJobAction, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <Input name="job" defaultValue={job ?? ''} list="metiers-equipe" placeholder="Métier" aria-label={`Métier de ${name}`} className="h-8 w-32 text-xs" />
      <Button size="sm" variant="outline" type="submit">OK</Button>
      {state.error && <span className="text-destructive text-xs">{state.error}</span>}
      {state.success && <span className="text-success text-xs">{state.success}</span>}
    </form>
  );
}

/** « + Nouveau profil » (propriétaire) : nom et métier ; bloqué à la limite de l'offre. */
export function NewProfileForm({ disabled, limitNote }: { disabled: boolean; limitNote: string | null }) {
  const [state, action] = useActionState<ProfileState, FormData>(createProfileAction, {});
  const form = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { if (state.success) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="profil-nom">Nom</Label><Input id="profil-nom" name="name" maxLength={60} required disabled={disabled} placeholder="ex. Léo" autoComplete="off" /></div>
        <div className="space-y-1.5"><Label htmlFor="profil-metier">Métier</Label><Input id="profil-metier" name="job" maxLength={60} disabled={disabled} list="metiers-equipe" placeholder="ex. Cuisinier" autoComplete="off" /></div>
      </div>
      {limitNote && <p className="text-muted-foreground text-sm">{limitNote}</p>}
      {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
      <SubmitButton disabled={disabled}><UserPlus /> Créer le profil</SubmitButton>
    </form>
  );
}

/**
 * « Connecter un appareil » : un QR code à scanner avec le téléphone ou la tablette (même Wi-Fi que cet ordinateur).
 * Le code sert une seule fois et expire au bout de quelques minutes ; « Nouveau code » en refait un.
 */
export function ProfileQrButton({ userId, name, self, offline = false }: { userId: number; name: string; self: boolean; offline?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState<LoginCode | null>(null);
  const [left, setLeft] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const generate = React.useCallback(async () => {
    setLoading(true);
    setCode(await createLoginCodeAction(userId));
    setLoading(false);
  }, [userId]);
  React.useEffect(() => {
    if (!open || !code?.ok) return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(code.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [open, code]);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => { setOpen(true); void generate(); }}><QrCode /> {self ? 'Connecter un autre appareil' : 'Connecter un appareil'}</Button>
      <TactileDialog open={open} onOpenChange={(value) => { setOpen(value); if (!value) setCode(null); }}>
        <TactileDialogContent className="w-[calc(100vw-2rem)] max-w-md space-y-4 p-5 sm:p-6">
          <TactileDialogHeader className="pr-8 text-left">
            <TactileDialogTitle>Connecter un appareil à {self ? 'votre profil' : `« ${name} »`}</TactileDialogTitle>
            <TactileDialogDescription>Scannez ce code avec l’appareil photo du téléphone ou de la tablette, sur le même Wi-Fi que cet ordinateur. Rien à taper.</TactileDialogDescription>
          </TactileDialogHeader>
          {offline && <p role="note" className="bg-warning/10 rounded-lg px-3 py-2 text-sm">Cet ordinateur n’est relié à aucun réseau local : ce code ne s’ouvrira que sur cet ordinateur. Connectez-le au Wi-Fi pour les téléphones.</p>}
          {!code || loading ? (
            <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden /> Préparation du code…</p>
          ) : !code.ok ? (
            <p role="alert" className="text-destructive text-sm">{code.error}</p>
          ) : (
            <div className="space-y-3">
              <div
                className={cn('mx-auto size-60 overflow-hidden rounded-xl bg-white p-2 [&>svg]:size-full', left === 0 && 'opacity-20')}
                role="img"
                aria-label={`QR code de connexion au profil ${code.name}`}
                dangerouslySetInnerHTML={{ __html: code.svg }}
              />
              <p className="text-center text-sm" aria-live="polite">{left > 0 ? `Valable ${Math.floor(left / 60)} min ${String(left % 60).padStart(2, '0')} s, une seule fois.` : 'Code expiré.'}</p>
              <details className="text-muted-foreground text-xs">
                <summary className="cursor-pointer">Pas d’appareil photo ? Ouvrir le lien</summary>
                <p className="mt-2 font-mono break-all" data-testid="lien-connexion">{code.url}</p>
              </details>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void generate()} disabled={loading}><RefreshCw /> Nouveau code</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Fermer</Button>
          </div>
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}

/** Déconnecter tous les appareils d'un profil (téléphone perdu, départ). */
export function SignOutDevicesButton({ userId }: { userId: number }) {
  const [state, action] = useActionState<ProfileState, FormData>(signOutDevicesAction, {});
  return (
    <form action={action} onSubmit={(event) => { if (!window.confirm('Déconnecter tous les appareils de ce profil ? Il faudra rescanner un QR code.')) event.preventDefault(); }}>
      <input type="hidden" name="userId" value={userId} />
      <Button size="sm" variant="ghost" type="submit"><LogOut /> Déconnecter ses appareils</Button>
      {state.error && <p role="alert" className="text-destructive text-xs">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-xs">{state.success}</p>}
    </form>
  );
}

export function RemoveProfileButton({ userId, name }: { userId: number; name: string }) {
  const [state, action] = useActionState<ProfileState, FormData>(removeProfileAction, {});
  return (
    <form action={action} onSubmit={(event) => { if (!window.confirm(`Retirer « ${name} » ? Ses appareils seront déconnectés ; ses tâches restent, à confier à quelqu’un d’autre.`)) event.preventDefault(); }}>
      <input type="hidden" name="userId" value={userId} />
      <Button size="sm" variant="ghost" type="submit">Retirer</Button>
      {state.error && <p role="alert" className="text-destructive text-xs">{state.error}</p>}
    </form>
  );
}
