'use client';

import { useActionState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import type { BusinessProfile } from '@/lib/db/schema';
import { addBlockedDateAction, saveProfileAction } from '../actions';

export function ProfileForm({ teamName, profile, canEdit }: { teamName: string; profile: BusinessProfile | null; canEdit: boolean }) {
  const [state, action] = useActionState(saveProfileAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <fieldset disabled={!canEdit} className="contents">
        <div className="space-y-1.5"><Label htmlFor="teamName">Nom de l’entreprise</Label><Input id="teamName" name="teamName" defaultValue={teamName} required /></div>
        <div className="space-y-1.5"><Label htmlFor="trade">Métier</Label><Input id="trade" name="trade" defaultValue={profile?.trade ?? ''} placeholder="Photographe de mariage" /></div>
        <div className="space-y-1.5"><Label htmlFor="city">Ville</Label><Input id="city" name="city" defaultValue={profile?.city ?? ''} /></div>
        <div className="space-y-1.5"><Label htmlFor="serviceArea">Zone d’intervention</Label><Input id="serviceArea" name="serviceArea" defaultValue={profile?.serviceArea ?? ''} placeholder="Rhône-Alpes, déplacements France entière" /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="description">Présentation</Label><Textarea id="description" name="description" rows={3} defaultValue={profile?.description ?? ''} placeholder="Votre style, votre approche, ce qui vous distingue." /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="offers">Offres et prestations</Label><Textarea id="offers" name="offers" rows={5} defaultValue={profile?.offers ?? ''} placeholder={'Formule Essentielle : cérémonie + couple, 6 h\nFormule Signature : journée complète, album inclus'} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="pricing">Tarifs</Label><Textarea id="pricing" name="pricing" rows={3} defaultValue={profile?.pricing ?? ''} placeholder={'Essentielle : à partir de 1 600 €\nSignature : à partir de 2 400 €'} /></div>
        <div className="space-y-1.5"><Label htmlFor="tone">Ton des réponses</Label><Select id="tone" name="tone" defaultValue={profile?.tone ?? 'chaleureux'}><option value="chaleureux">Chaleureux</option><option value="professionnel">Professionnel</option><option value="decontracte">Décontracté</option></Select></div>
        <div className="space-y-1.5"><Label htmlFor="replyEmail">Adresse de réponse</Label><Input id="replyEmail" name="replyEmail" type="email" defaultValue={profile?.replyEmail ?? ''} placeholder="Les couples vous répondront ici" /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="signature">Signature</Label><Textarea id="signature" name="signature" rows={3} defaultValue={profile?.signature ?? ''} placeholder={'Camille Martin\nAtelier Lumière — 06 12 34 56 78'} /></div>
        <div className="space-y-3 sm:col-span-2">
          {state.error && <p className="text-destructive text-sm">{state.error}</p>}
          {state.success && <p className="text-success text-sm">{state.success}</p>}
          <SubmitButton>Enregistrer le profil</SubmitButton>
        </div>
      </fieldset>
    </form>
  );
}

export function BlockedDateForm() {
  const [state, action] = useActionState(addBlockedDateAction, {});
  return (
    <form action={action} className="space-y-2">
      <div className="flex gap-2">
        <Input name="day" type="date" required aria-label="Date" />
        <SubmitButton variant="outline">Bloquer</SubmitButton>
      </div>
      <Input name="note" placeholder="Note (facultatif) : mariage Dupont" maxLength={120} />
      {state.error && <p className="text-destructive text-sm">{state.error}</p>}
    </form>
  );
}
