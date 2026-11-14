'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { usePathname } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { AutoRefresh } from '@/components/app/auto-refresh';
import { useGreetingPlaying } from '@/components/app/greeting-signal';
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

export type ReviewProfile = Partial<Record<ProfileField, string | null>>;
export type ReviewSuggestion = {
  data: ProfileSuggestionData;
  origins: Partial<Record<ProfileField, string>>;
  sources: string[];
  checks: string[];
  collectedAt: string | null;
};

type FieldName = ProfileField | 'teamName';
type Field = {
  name: FieldName;
  label: string;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  type?: 'tel' | 'email';
  inputMode?: 'url';
  /** Texte long : nombre de lignes en édition (résumé limité à trois lignes). */
  rows?: number;
  options?: readonly (readonly [string, string])[];
};

const TONES = [['chaleureux', 'Chaleureux'], ['professionnel', 'Professionnel'], ['decontracte', 'Décontracté']] as const;

/** Les trois blocs de la fiche, dans l'ordre où on les lit. */
export const WELCOME_BLOCKS: readonly { id: string; title: string; fields: readonly Field[] }[] = [
  {
    id: 'activite',
    title: 'Votre activité',
    fields: [
      { name: 'teamName', label: 'Nom de l’entreprise', required: true, maxLength: 100 },
      { name: 'trade', label: 'Métier', placeholder: 'Photographe de mariage', maxLength: 100 },
      { name: 'city', label: 'Ville', maxLength: 100 },
      { name: 'serviceArea', label: 'Zone d’intervention', placeholder: 'Rhône-Alpes, déplacements dans toute la France', maxLength: 200 },
      { name: 'description', label: 'Présentation', rows: 3 },
    ],
  },
  {
    id: 'coordonnees',
    title: 'Vos coordonnées',
    fields: [
      { name: 'phone', label: 'Téléphone', type: 'tel', maxLength: 40 },
      { name: 'website', label: 'Site web', inputMode: 'url', maxLength: 255 },
      { name: 'replyEmail', label: 'Adresse de réponse', type: 'email', maxLength: 255 },
      { name: 'signature', label: 'Signature', rows: 3 },
    ],
  },
  {
    id: 'offres',
    title: 'Vos offres et votre ton',
    fields: [
      { name: 'offers', label: 'Offres', rows: 4 },
      { name: 'pricing', label: 'Tarifs', rows: 3 },
      { name: 'tone', label: 'Ton des réponses', options: TONES },
    ],
  },
];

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

/** « a », « a et b », « a, b et c ». */
function joinFr(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`;
}

/** Ce qu'on lit dans le résumé : le site sans « https:// », le ton par son nom. */
function display(field: Field, value: string): string {
  if (field.options) return field.options.find(([key]) => key === value)?.[1] ?? value;
  if (field.name === 'website') return value.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return value;
}

function initialValues(teamName: string, profile: ReviewProfile | null, suggestion: ReviewSuggestion | null): Record<FieldName, string> {
  const values = { teamName } as Record<FieldName, string>;
  for (const block of WELCOME_BLOCKS) {
    for (const field of block.fields) {
      if (field.name === 'teamName') continue;
      values[field.name] = profile?.[field.name]?.trim() || suggestion?.data[field.name]?.trim() || '';
    }
  }
  values.tone ||= 'chaleureux';
  return values;
}

function Block({ block, values, editing, onToggle, onChange }: {
  block: (typeof WELCOME_BLOCKS)[number];
  values: Record<FieldName, string>;
  editing: boolean;
  onToggle: () => void;
  onChange: (name: FieldName, value: string) => void;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="border-t pt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-sm font-medium">{block.title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onToggle} className="text-muted-foreground hover:text-foreground -mr-2 h-8">
          {editing ? 'Terminé' : 'Modifier'}
        </Button>
      </div>
      {editing ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {block.fields.map((field) => {
            const id = `${titleId}-${field.name}`;
            const wide = Boolean(field.rows) || block.fields.length % 2 === 1 && field === block.fields.at(-1);
            return (
              <div key={field.name} className={wide ? 'min-w-0 space-y-1.5 sm:col-span-2' : 'min-w-0 space-y-1.5'}>
                <Label htmlFor={id}>{field.label}</Label>
                {field.options ? (
                  <Select id={id} name={field.name} value={values[field.name]} onChange={(event) => onChange(field.name, event.target.value)}>
                    {field.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </Select>
                ) : field.rows ? (
                  <Textarea id={id} name={field.name} rows={field.rows} value={values[field.name]} onChange={(event) => onChange(field.name, event.target.value)} />
                ) : (
                  <Input
                    id={id}
                    name={field.name}
                    value={values[field.name]}
                    onChange={(event) => onChange(field.name, event.target.value)}
                    required={field.required}
                    maxLength={field.maxLength}
                    placeholder={field.placeholder}
                    type={field.type}
                    inputMode={field.inputMode}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <dl className="mt-3 grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
          {block.fields.map((field) => {
            const value = values[field.name]?.trim() ?? '';
            return (
              <div key={field.name} className="contents">
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd className={field.rows ? 'line-clamp-3 min-w-0 break-words whitespace-pre-line' : 'min-w-0 break-words'}>
                  {value ? display(field, value) : <span className="text-muted-foreground/70">À compléter</span>}
                </dd>
                {/* Valeur envoyée telle quelle à l'enregistrement, même quand le bloc reste fermé. */}
                <input type="hidden" name={field.name} value={values[field.name] ?? ''} />
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

/**
 * L'arrivée : la fiche de l'entreprise, préparée à partir du compte Google pendant le chargement, se relit d'un coup
 * d'œil en trois blocs et se valide en un clic. Un bloc se corrige sur place ; rien de technique n'est montré.
 */
export function WelcomeSheet({ teamId, teamName, firstName, status, profile, suggestion }: {
  teamId: number;
  teamName: string;
  firstName: string | null;
  /** `null` : rien à valider (la fenêtre reste montée pour garder la confirmation après l'enregistrement). */
  status: 'en_cours' | 'pret' | null;
  profile: ReviewProfile | null;
  suggestion: ReviewSuggestion | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [waitingClosed, setWaitingClosed] = useState(false);
  // L'Accueil salue d'abord (le calendrier écrit le mot) : la fenêtre s'ouvre ensuite. Rien d'ouvert avant le montage,
  // pour qu'un rechargement n'affiche pas la fenêtre un instant avant la salutation.
  const greeting = useGreetingPlaying();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [saved, setSaved] = useState(false);
  const [values, setValues] = useState(() => initialValues(teamName, profile, suggestion));
  const [editing, setEditing] = useState<Set<string>>(() => new Set(teamName.trim() ? [] : ['activite']));
  const [state, action] = useActionState(saveProfileAction, {});
  const key = laterKey(teamId, suggestion?.collectedAt ?? null);
  // La page de la fiche montre déjà la proposition dans son formulaire : pas de second affichage.
  const onProfilePage = pathname === '/dashboard/profil';
  const title = firstName ? `Bienvenue, ${firstName}` : 'Bienvenue';

  useEffect(() => {
    if (status !== 'pret' || !suggestion || onProfilePage || readLater(key) || greeting) return;
    setValues(initialValues(teamName, profile, suggestion));
    setOpen(true);
    // La proposition change seulement quand une nouvelle collecte se termine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, suggestion?.collectedAt, onProfilePage, key, greeting]);
  useEffect(() => {
    if (!state.success) return;
    setOpen(false);
    setSaved(true);
    const timer = setTimeout(() => setSaved(false), 6000);
    return () => clearTimeout(timer);
  }, [state]);

  const later = () => {
    try { window.localStorage.setItem(key, String(Date.now())); } catch { /* navigation privée : la fiche reviendra */ }
    setOpen(false);
  };
  const toggle = (id: string) => setEditing((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const change = (name: FieldName, value: string) => setValues((current) => ({ ...current, [name]: value }));

  if (saved) {
    return (
      <div role="status" className="bg-popover fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-2.5 text-sm shadow-lg">
        <CheckCircle2 className="text-success size-4 shrink-0" aria-hidden /> Fiche enregistrée.
      </div>
    );
  }
  if (onProfilePage) return null;

  if (status === 'en_cours') {
    return (
      <>
        <AutoRefresh everyMs={3000} />
        <TactileDialog open={mounted && !waitingClosed && !greeting} onOpenChange={(next) => { if (!next) setWaitingClosed(true); }}>
          <TactileDialogContent className="bg-card w-[calc(100vw-1rem)] max-w-xl space-y-6 p-6">
            <TactileDialogHeader>
              <TactileDialogTitle className="text-2xl font-semibold tracking-tight">{title}</TactileDialogTitle>
              <TactileDialogDescription className="text-muted-foreground mt-1.5 text-sm">Votre fiche se prépare à partir de votre compte Google.</TactileDialogDescription>
            </TactileDialogHeader>
            <div aria-hidden className="space-y-5">
              {WELCOME_BLOCKS.map((block) => (
                <div key={block.id} className="space-y-3 border-t pt-5">
                  <div className="bg-muted h-3.5 w-32 animate-pulse rounded" />
                  <div className="bg-muted/70 h-3 w-full animate-pulse rounded" />
                  <div className="bg-muted/70 h-3 w-3/4 animate-pulse rounded" />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" onClick={() => setWaitingClosed(true)}>Découvrir en attendant</Button>
            </div>
          </TactileDialogContent>
        </TactileDialog>
      </>
    );
  }
  if (status !== 'pret' || !suggestion) return null;

  return (
    <TactileDialog open={open && !greeting} onOpenChange={(next) => { if (!next) later(); }}>
      <TactileDialogContent className="bg-card w-[calc(100vw-1rem)] max-w-xl p-6">
        <TactileDialogHeader>
          <TactileDialogTitle className="text-2xl font-semibold tracking-tight">{title}</TactileDialogTitle>
          <TactileDialogDescription className="text-muted-foreground mt-1.5 text-sm">
            Votre fiche est prête. Elle sert à répondre en votre nom : un coup d’œil suffit.
          </TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="mt-6 space-y-5">
          {WELCOME_BLOCKS.map((block) => (
            <Block key={block.id} block={block} values={values} editing={editing.has(block.id)} onToggle={() => toggle(block.id)} onChange={change} />
          ))}
          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          <div className="bg-card sticky -bottom-6 -mx-6 -mb-6 flex flex-col gap-3 border-t px-6 pt-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-xs">{suggestion.sources.length ? `Préparée à partir de ${joinFr(suggestion.sources)}.` : 'Tout reste modifiable ensuite.'}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={later}>Plus tard</Button>
              <SubmitButton pendingLabel="Enregistrement…">C’est parfait</SubmitButton>
            </div>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}
