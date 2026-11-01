'use client';

import { useActionState, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FileSpreadsheet, Plus, Search, Sparkles, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { createSpreadsheetAction } from '@/app/(app)/dashboard/tableur/actions';
import { cn } from '@/lib/utils';

export type SpreadsheetChoice = {
  id: string;
  name: string;
  modifiedAt: string | null;
  owner: string | null;
  lastEditor: string | null;
  aumatly: boolean;
};

const QUICK = 5;

const modified = (choice: SpreadsheetChoice) => {
  if (!choice.modifiedAt) return null;
  const date = new Date(choice.modifiedAt);
  const sameDay = date.toDateString() === new Date().toDateString();
  const when = sameDay
    ? `aujourd’hui à ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date)}`
    : `le ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(date)}`;
  return `Modifié ${when}${choice.lastEditor ? ` par ${choice.lastEditor}` : ''}`;
};

const href = (id: string) => `/dashboard/tableur?id=${encodeURIComponent(id)}`;

/** Choix du tableur ouvert (liste tenue à jour depuis Google Drive) et création d'un nouveau tableur. */
export function SpreadsheetPicker({ choices, selected }: { choices: SpreadsheetChoice[]; selected: string | null }) {
  const [listOpen, setListOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [state, action] = useActionState(createSpreadsheetAction, {});
  const current = choices.find((choice) => choice.id === selected) ?? null;
  // Accès rapide : le tableur Aumatly, celui qui est ouvert, puis les plus récents.
  const quick = useMemo(() => {
    const ordered = [...choices.filter((choice) => choice.aumatly), ...choices.filter((choice) => !choice.aumatly)];
    const picked = ordered.slice(0, QUICK);
    if (current && !picked.some((choice) => choice.id === current.id)) picked.push(current);
    return picked;
  }, [choices, current]);
  const found = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('fr-FR');
    return needle ? choices.filter((choice) => choice.name.toLocaleLowerCase('fr-FR').includes(needle)) : choices;
  }, [choices, query]);

  return (
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
      <nav aria-label="Vos tableurs" className="-mx-4 min-w-0 flex-1 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
        <div className="flex w-max gap-2">
          {quick.map((choice) => (
            <Link
              key={choice.id}
              href={href(choice.id)}
              aria-current={choice.id === selected ? 'page' : undefined}
              title={choice.name}
              className={cn(
                'flex max-w-64 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
                choice.id === selected ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
              )}
            >
              {choice.aumatly ? <Sparkles className="text-primary size-4 shrink-0" aria-hidden /> : <FileSpreadsheet className="size-4 shrink-0" aria-hidden />}
              <span className="truncate">{choice.name}</span>
            </Link>
          ))}
        </div>
      </nav>
      <div className="flex shrink-0 flex-wrap gap-2">
        {choices.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => setListOpen(true)} aria-haspopup="dialog">
            Tous vos tableurs ({choices.length}) <ChevronDown />
          </Button>
        )}
        <Button type="button" size="sm" onClick={() => setCreateOpen(true)} aria-haspopup="dialog"><Plus /> Nouveau tableur</Button>
      </div>

      <TactileDialog open={listOpen} onOpenChange={setListOpen}>
        <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-lg space-y-4 rounded-2xl p-5 sm:p-6">
          <TactileDialogHeader>
            <TactileDialogTitle>Vos tableurs Google</TactileDialogTitle>
            <TactileDialogDescription>Tels qu’ils sont maintenant dans votre Google Drive, les plus récents d’abord.</TactileDialogDescription>
          </TactileDialogHeader>
          <div className="relative">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un tableur" aria-label="Rechercher un tableur" className="pl-9" autoFocus />
          </div>
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto" aria-label="Tableurs">
            {found.map((choice) => (
              <li key={choice.id}>
                <Link
                  href={href(choice.id)}
                  onClick={() => setListOpen(false)}
                  aria-current={choice.id === selected ? 'page' : undefined}
                  className={cn('flex min-w-0 items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-muted', choice.id === selected && 'bg-muted')}
                >
                  {choice.aumatly ? <Sparkles className="text-primary mt-0.5 size-4 shrink-0" aria-hidden /> : <FileSpreadsheet className="text-success mt-0.5 size-4 shrink-0" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{choice.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {choice.aumatly ? 'Rempli automatiquement par Aumatly · ' : ''}{modified(choice) ?? 'Date de modification inconnue'}
                    </span>
                  </span>
                  {choice.owner && <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs" title={`Partagé par ${choice.owner}`}><Users className="size-3.5" aria-hidden /> Partagé</span>}
                </Link>
              </li>
            ))}
            {found.length === 0 && <li className="text-muted-foreground px-3 py-6 text-center text-sm">Aucun tableur ne correspond à « {query} ».</li>}
          </ul>
        </TactileDialogContent>
      </TactileDialog>

      <TactileDialog open={createOpen} onOpenChange={setCreateOpen}>
        <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
          <TactileDialogHeader>
            <TactileDialogTitle>Nouveau tableur</TactileDialogTitle>
            <TactileDialogDescription>Créé dans votre Google Drive (dossier « Aumatly »), puis ouvert ici avec tous les outils.</TactileDialogDescription>
          </TactileDialogHeader>
          <form action={action} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nouveau-tableur">Nom du tableur</Label>
              <Input id="nouveau-tableur" name="name" defaultValue="Nouveau tableur" required maxLength={200} autoFocus />
            </div>
            {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Annuler</Button>
              <SubmitButton pendingLabel="Création…">Créer le tableur</SubmitButton>
            </div>
          </form>
        </TactileDialogContent>
      </TactileDialog>
    </div>
  );
}
