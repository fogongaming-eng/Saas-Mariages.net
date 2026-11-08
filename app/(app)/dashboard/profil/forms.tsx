'use client';

import { useActionState } from 'react';
import { Sparkles } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import type { BusinessProfile, ProfileField, ProfileSuggestionData } from '@/lib/db/schema';
import { addBlockedDateAction, prefillProfileAction, saveProfileAction } from '../actions';

/** Repère d'un champ récupéré par Aumatly (signature Gmail, IA…) : à relire avant d'enregistrer. */
function Proposed({ origin }: { origin?: string }) {
  return <span className="text-primary ml-1.5 inline-flex items-center gap-1 text-[11px] font-normal"><Sparkles className="size-3" aria-hidden /> {origin ? `proposé d’après ${origin}` : 'proposé par l’IA'}</span>;
}

export function ProfileForm({ teamName, profile, canEdit, suggestion = null, origins = {} }: {
  teamName: string;
  profile: BusinessProfile | null;
  canEdit: boolean;
  /** Fiche récupérée par Aumatly : elle remplit seulement les champs encore vides. */
  suggestion?: ProfileSuggestionData | null;
  /** D'où vient chaque champ proposé (« Signature Gmail », « IA, d'après vos e-mails… »). */
  origins?: Partial<Record<ProfileField, string>>;
}) {
  const [state, action] = useActionState(saveProfileAction, {});
  const value = (field: ProfileField) => profile?.[field]?.trim() || suggestion?.[field]?.trim() || '';
  const proposed = (field: ProfileField) => !profile?.[field]?.trim() && Boolean(suggestion?.[field]?.trim());
  const label = (field: ProfileField, text: string) => <Label htmlFor={field}>{text}{proposed(field) && <Proposed origin={origins[field]} />}</Label>;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <fieldset disabled={!canEdit} className="contents">
        <div className="space-y-1.5"><Label htmlFor="teamName">Nom de l’entreprise</Label><Input id="teamName" name="teamName" defaultValue={teamName} required /></div>
        <div className="space-y-1.5">{label('trade', 'Métier')}<Input id="trade" name="trade" defaultValue={value('trade')} placeholder="Photographe de mariage" /></div>
        <div className="space-y-1.5">{label('city', 'Ville')}<Input id="city" name="city" defaultValue={value('city')} /></div>
        <div className="space-y-1.5">{label('serviceArea', 'Zone d’intervention')}<Input id="serviceArea" name="serviceArea" defaultValue={value('serviceArea')} placeholder="Rhône-Alpes, déplacements France entière" /></div>
        <div className="space-y-1.5 sm:col-span-2">{label('description', 'Présentation')}<Textarea id="description" name="description" rows={3} defaultValue={value('description')} placeholder="Votre style, votre approche, ce qui vous distingue." /></div>
        <div className="space-y-1.5 sm:col-span-2">{label('offers', 'Offres et prestations')}<Textarea id="offers" name="offers" rows={5} defaultValue={value('offers')} placeholder={'Formule Essentielle : cérémonie + client, 6 h\nFormule Signature : journée complète, album inclus'} /></div>
        <div className="space-y-1.5 sm:col-span-2">{label('pricing', 'Tarifs')}<Textarea id="pricing" name="pricing" rows={3} defaultValue={value('pricing')} placeholder={'Essentielle : à partir de 1 600 €\nSignature : à partir de 2 400 €'} /></div>
        <div className="space-y-1.5">{label('tone', 'Ton des réponses')}<Select id="tone" name="tone" defaultValue={value('tone') || 'chaleureux'}><option value="chaleureux">Chaleureux</option><option value="professionnel">Professionnel</option><option value="decontracte">Décontracté</option></Select></div>
        <div className="space-y-1.5">{label('replyEmail', 'Adresse de réponse')}<Input id="replyEmail" name="replyEmail" type="email" defaultValue={value('replyEmail')} placeholder="Les clients vous répondront ici" /></div>
        <div className="space-y-1.5">{label('phone', 'Téléphone')}<Input id="phone" name="phone" type="tel" maxLength={40} defaultValue={value('phone')} placeholder="06 12 34 56 78" /></div>
        <div className="space-y-1.5">{label('website', 'Site web')}<Input id="website" name="website" inputMode="url" maxLength={255} defaultValue={value('website')} placeholder="https://www.votre-site.fr" /></div>
        <div className="space-y-1.5 sm:col-span-2">{label('signature', 'Signature')}<Textarea id="signature" name="signature" rows={3} defaultValue={value('signature')} placeholder={'Camille Martin\nAtelier Lumière — 06 12 34 56 78'} /></div>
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

/** « Récupérer mes informations » : signature et adresse Gmail, e-mails envoyés, demandes, tarifs ; l'IA complète si elle est là. */
export function PrefillProfileButton({ again }: { again: boolean }) {
  const [state, action] = useActionState(prefillProfileAction, {});
  return (
    <form action={action} className="space-y-2">
      <SubmitButton variant={again ? 'outline' : 'default'} pendingLabel="Lecture de Gmail, de vos e-mails et de vos tarifs…">
        <Sparkles /> {again ? 'Relancer la récupération' : 'Récupérer mes informations'}
      </SubmitButton>
      {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
    </form>
  );
}
