'use client';

import { useActionState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SubmitButton } from '@/components/submit-button';
import type { ActionState } from '@/lib/auth/middleware';
import { inviteTeamMember, removeTeamMember } from '@/app/(auth)/actions';
import { setMemberJobAction, type JobState } from './actions';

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
