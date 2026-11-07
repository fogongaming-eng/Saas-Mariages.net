'use client';

import { useActionState, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Check, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { AutoRefresh } from '@/components/app/auto-refresh';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { saveProfileAction } from '@/app/(app)/dashboard/actions';
import type { ProfileField, ProfileSuggestionData } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

export type ReviewProfile = Partial<Record<ProfileField, string | null>>;
export type ReviewSuggestion = {
  data: ProfileSuggestionData;
  origins: Partial<Record<ProfileField, string>>;
  sources: string[];
  checks: string[];
  collectedAt: string | null;
};

const LATER_MS = 24 * 3_600_000;
const laterKey = (teamId: number, collectedAt: string | null) => `aumatly.fiche.plus-tard.${teamId}.${collectedAt ?? ''}`;

function readLater(key: string): boolean {
  try {
    const at = Number(window.localStorage.getItem(key));
    return Number.isFinite(at) && at > 0 && Date.now() - at < LATER_MS;
  } catch {
    return false;
  }
}

const SAVED = 'Déjà enregistré';

/** Provenance d'un champ, ou « À compléter » quand rien n'a été trouvé. */
function Origin({ text, empty }: { text?: string; empty: boolean }) {
  if (empty) return <span className="text-muted-foreground text-[11px] font-normal">À compléter</span>;
  if (!text) return null;
  if (text === SAVED) return <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px] font-normal"><Check className="size-3" aria-hidden /> {text}</span>;
  return <span className="text-primary inline-flex items-center gap-1 text-[11px] font-normal"><Sparkles className="size-3" aria-hidden /> {text}</span>;
}

/**
 * Pendant le chargement, Aumatly rassemble ce qu'il trouve (signature et adresse Gmail, e-mails envoyés, tarifs ; l'IA
 * complète si elle est configurée). Ici, la personne valide ou corrige tout en une fois : c'est réglé. Plus tard, tout se
 * modifie dans Paramètres › Profil de l'entreprise.
 */
export function ProfileReview({ teamId, teamName, status, profile, suggestion }: {
  teamId: number;
  teamName: string;
  status: 'en_cours' | 'pret';
  profile: ReviewProfile | null;
  suggestion: ReviewSuggestion | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [state, action] = useActionState(saveProfileAction, {});
  const key = laterKey(teamId, suggestion?.collectedAt ?? null);
  // La page Profil de l'entreprise montre déjà la proposition dans son formulaire : pas de second affichage.
  const onProfilePage = pathname === '/dashboard/profil';
  useEffect(() => {
    if (status === 'pret' && suggestion && !onProfilePage && !readLater(key)) setOpen(true);
  }, [status, suggestion, onProfilePage, key]);
  useEffect(() => {
    if (!state.success) return;
    setOpen(false);
    setDone(true);
    const timer = setTimeout(() => setDone(false), 8000);
    return () => clearTimeout(timer);
  }, [state]);

  const later = () => {
    try { window.localStorage.setItem(key, String(Date.now())); } catch { /* navigation privée : la fiche reviendra */ }
    setOpen(false);
  };

  if (status === 'en_cours') {
    if (onProfilePage) return null;
    return (
      <div role="status" className="bg-card fixed bottom-4 left-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg sm:max-w-sm lg:left-[17rem]">
        <AutoRefresh everyMs={3000} />
        <Loader2 className="text-primary size-4 shrink-0 animate-spin" aria-hidden />
        <span>Aumatly rassemble vos informations (Gmail, Google, tarifs) : votre fiche arrive, prête à valider.</span>
      </div>
    );
  }

  if (done) {
    return (
      <div role="status" className="bg-card fixed bottom-4 left-4 z-30 flex max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg sm:max-w-sm lg:left-[17rem]">
        <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
        <span>C’est réglé. Pour corriger plus tard : Paramètres › Profil de l’entreprise.</span>
      </div>
    );
  }
  if (!suggestion) return null;

  const value = (field: ProfileField) => profile?.[field]?.trim() || suggestion.data[field]?.trim() || '';
  const origin = (field: ProfileField) => (profile?.[field]?.trim() ? SAVED : suggestion.origins[field]);
  const label = (field: ProfileField, text: string, optional = true) => (
    <Label htmlFor={`fiche-${field}`} className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span>{text}{!optional && <span aria-hidden> *</span>}</span>
      <Origin text={origin(field)} empty={!value(field)} />
    </Label>
  );
  const input = (field: ProfileField, text: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="min-w-0 space-y-1.5">{label(field, text)}<Input id={`fiche-${field}`} name={field} defaultValue={value(field)} {...props} /></div>
  );
  const area = (field: ProfileField, text: string, rows: number, className?: string) => (
    <div className={cn('min-w-0 space-y-1.5', className)}>{label(field, text)}<Textarea id={`fiche-${field}`} name={field} defaultValue={value(field)} rows={rows} /></div>
  );

  return (
    <TactileDialog open={open} onOpenChange={(next) => { if (!next) later(); }}>
      <TactileDialogContent className="bg-card w-[calc(100vw-1rem)] max-w-2xl space-y-4 rounded-2xl p-4 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Votre fiche est prête</TactileDialogTitle>
          <TactileDialogDescription>
            Aumatly l’a remplie pendant le chargement{suggestion.sources.length ? `, d’après ${suggestion.sources.join(', ')}` : ''}. Vérifiez, corrigez si
            besoin, puis validez : c’est réglé. Tout reste modifiable dans Paramètres › Profil de l’entreprise.
          </TactileDialogDescription>
        </TactileDialogHeader>
        {suggestion.checks.length > 0 && (
          <ul className="space-y-1">
            {suggestion.checks.map((check) => <li key={check} className="text-warning flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {check}</li>)}
          </ul>
        )}
        <form action={action} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="fiche-teamName">Nom de l’entreprise <span aria-hidden>*</span></Label>
              <Input id="fiche-teamName" name="teamName" defaultValue={teamName} required maxLength={100} />
            </div>
            {input('trade', 'Métier', { placeholder: 'Photographe de mariage', maxLength: 100 })}
            {input('city', 'Ville', { maxLength: 100 })}
            {input('serviceArea', 'Zone d’intervention', { placeholder: 'Rhône-Alpes, déplacements France entière', maxLength: 200 })}
            {input('phone', 'Téléphone', { type: 'tel', maxLength: 40 })}
            {input('website', 'Site web', { inputMode: 'url', maxLength: 255 })}
            {input('replyEmail', 'Adresse de réponse', { type: 'email', maxLength: 255 })}
            <div className="min-w-0 space-y-1.5">
              {label('tone', 'Ton des réponses')}
              <Select id="fiche-tone" name="tone" defaultValue={value('tone') || 'chaleureux'}>
                <option value="chaleureux">Chaleureux</option>
                <option value="professionnel">Professionnel</option>
                <option value="decontracte">Décontracté</option>
              </Select>
            </div>
            {area('signature', 'Signature', 3, 'sm:col-span-2')}
            {area('description', 'Présentation', 3, 'sm:col-span-2')}
            {area('offers', 'Offres et prestations', 4, 'sm:col-span-2')}
            {area('pricing', 'Tarifs', 3, 'sm:col-span-2')}
          </div>
          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          <div className="bg-card sticky -bottom-4 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t px-4 pt-3 pb-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
            <Button type="button" variant="ghost" onClick={later}>Plus tard</Button>
            <SubmitButton pendingLabel="Enregistrement…">Valider ma fiche</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}
