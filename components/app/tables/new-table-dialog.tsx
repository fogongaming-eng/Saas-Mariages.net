'use client';

import { useActionState, useEffect, useId, useState, useTransition } from 'react';
import { Database, LayoutTemplate, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { createTableAction, createTemplateAction, deleteTemplateAction } from '@/app/(app)/dashboard/tableur/actions';
import type { SheetSource } from '@/lib/db/schema';
import type { SheetTemplate } from '@/lib/sheets/tables';
import { cn } from '@/lib/utils';
import { SheetLogo } from './sheet-logo';

/** Données d'Aumatly qu'un nouveau tableau peut reprendre. */
export type PrefillSource = { source: SheetSource; title: string; tab: string; description: string; count: number; one: string; many: string; none: string };
export type PrefillChoice = 'vide' | `source:${SheetSource}` | `modele:${number}`;

const DEFAULT_NAME = 'Nouveau tableau';
const countLabel = (source: PrefillSource) => (source.count ? `${source.count} ${source.count > 1 ? source.many : source.one}` : source.none);

function Option({ value, checked, onSelect, title, meta, children, icon }: {
  value: PrefillChoice; checked: boolean; onSelect: (value: PrefillChoice) => void; title: string; meta?: string; children?: React.ReactNode; icon: React.ReactNode;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
        checked ? 'border-[var(--tactile-green)]/60 bg-[var(--tactile-green)]/[0.06]' : 'hover:bg-muted/50',
      )}
    >
      <input id={id} type="radio" name="prefill" value={value} checked={checked} onChange={() => onSelect(value)} className="accent-[var(--tactile-green)] mt-1 size-4 shrink-0" />
      <span className="mt-0.5 shrink-0" aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">{title}{meta && <span className="text-muted-foreground text-xs font-normal">{meta}</span>}</span>
        {children && <span className="text-muted-foreground block text-xs">{children}</span>}
      </span>
    </label>
  );
}

/**
 * « + Nouveau tableau » : vide par défaut ; sinon prérempli avec des données d'Aumatly (tenues à jour si on le veut) ou
 * avec les colonnes d'un modèle, que l'on crée ici une fois pour toutes.
 */
export function NewTableButton({ sources, templates: initialTemplates, initial = 'vide', label = 'Nouveau tableau', variant = 'default', size = 'sm' }: {
  sources: PrefillSource[];
  templates: SheetTemplate[];
  initial?: PrefillChoice;
  label?: string;
  variant?: React.ComponentProps<typeof Button>['variant'];
  size?: React.ComponentProps<typeof Button>['size'];
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'tableau' | 'modele'>('tableau');
  const [templates, setTemplates] = useState(initialTemplates);
  const [choice, setChoice] = useState<PrefillChoice>(initial);
  const [name, setName] = useState(DEFAULT_NAME);
  const [touched, setTouched] = useState(false);
  const [keepUpdated, setKeepUpdated] = useState(true);
  const [state, action] = useActionState(createTableAction, {});
  const [templateState, templateAction] = useActionState(createTemplateAction, {});
  const [deleting, startDelete] = useTransition();
  useEffect(() => setTemplates(initialTemplates), [initialTemplates]);

  const nameFor = (value: PrefillChoice) => {
    const source = sources.find((item) => value === `source:${item.source}`);
    if (source) return source.title;
    const template = templates.find((item) => value === `modele:${item.id}`);
    return template?.name ?? DEFAULT_NAME;
  };
  const select = (value: PrefillChoice) => {
    setChoice(value);
    if (!touched) setName(nameFor(value));
  };
  const show = (next: boolean) => {
    setOpen(next);
    if (next) {
      setView('tableau');
      setChoice(initial);
      setTouched(false);
      setName(nameFor(initial));
      setKeepUpdated(true);
    }
  };

  // Modèle tout juste enregistré : il rejoint la liste, choisi pour ce tableau.
  useEffect(() => {
    const created = templateState.template;
    if (!created) return;
    setTemplates((list) => (list.some((item) => item.id === created.id) ? list : [...list, created].sort((a, b) => a.name.localeCompare(b.name, 'fr'))));
    setChoice(`modele:${created.id}`);
    if (!touched) setName(created.name);
    setView('tableau');
  }, [templateState, touched]);

  const removeTemplate = (template: SheetTemplate) => startDelete(async () => {
    const result = await deleteTemplateAction(template.id);
    if (!result.ok) return;
    setTemplates((list) => list.filter((item) => item.id !== template.id));
    if (choice === `modele:${template.id}`) select('vide');
  });

  const selectedSource = sources.find((item) => choice === `source:${item.source}`);

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => show(true)} aria-haspopup="dialog"><Plus /> {label}</Button>
      <TactileDialog open={open} onOpenChange={show}>
        <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-xl space-y-4 rounded-2xl p-5 sm:p-6">
          {view === 'tableau' ? (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle>Nouveau tableau</TactileDialogTitle>
                <TactileDialogDescription>Créé dans votre Google Drive (dossier « Aumatly »), puis ouvert ici avec tous les outils.</TactileDialogDescription>
              </TactileDialogHeader>
              <form key="tableau" action={action} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="nouveau-tableau-nom">Nom du tableau</Label>
                  <Input id="nouveau-tableau-nom" name="name" value={name} onChange={(event) => { setName(event.target.value); setTouched(true); }} required maxLength={200} autoFocus />
                </div>
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Préremplissage</legend>
                  <Option value="vide" checked={choice === 'vide'} onSelect={select} title="Vide" icon={<SheetLogo className="h-5 w-4" />}>
                    Un tableau vierge, à remplir vous-même.
                  </Option>
                  {sources.length > 0 && <p className="text-muted-foreground pt-2 text-[11px] font-semibold tracking-wide uppercase">Avec vos données Aumatly</p>}
                  {sources.map((source) => (
                    <div key={source.source} className="space-y-2">
                      <Option value={`source:${source.source}`} checked={choice === `source:${source.source}`} onSelect={select} title={source.tab} meta={countLabel(source)} icon={<Database className="text-[var(--tactile-green)] size-4" />}>
                        {source.description}
                      </Option>
                      {/* Juste sous la source choisie : le tableau reste-t-il à jour tout seul ? */}
                      {selectedSource?.source === source.source && (
                        <label className="ml-7 flex items-start gap-2 text-sm">
                          <input type="checkbox" name="keepUpdated" checked={keepUpdated} onChange={(event) => setKeepUpdated(event.target.checked)} className="accent-[var(--tactile-green)] mt-0.5 size-4" />
                          <span>
                            Le tenir à jour automatiquement
                            <span className="text-muted-foreground block text-xs">Aumatly réécrit l’onglet « {source.tab} » quand vos données changent ; ajoutez vos propres onglets à côté.</span>
                          </span>
                        </label>
                      )}
                    </div>
                  ))}
                  <p className="text-muted-foreground pt-2 text-[11px] font-semibold tracking-wide uppercase">Vos modèles</p>
                  {templates.map((template) => (
                    <div key={template.id} className="flex items-start gap-1">
                      <div className="min-w-0 flex-1">
                        <Option value={`modele:${template.id}`} checked={choice === `modele:${template.id}`} onSelect={select} title={template.name} meta={`${template.columns.length} colonne${template.columns.length > 1 ? 's' : ''}`} icon={<LayoutTemplate className="text-[var(--tactile-green)] size-4" />}>
                          <span className="block truncate">{template.columns.join(' · ')}</span>
                        </Option>
                      </div>
                      <Button type="button" variant="ghost" size="icon" disabled={deleting} onClick={() => removeTemplate(template)} aria-label={`Supprimer le modèle ${template.name}`}><Trash2 className="size-4" /></Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" onClick={() => setView('modele')}><Plus /> Créer un modèle de préremplissage</Button>
                </fieldset>
                {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
                <div className="bg-card sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 border-t px-5 pt-3 pb-5 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
                  <Button type="button" variant="ghost" onClick={() => show(false)}>Annuler</Button>
                  <SubmitButton pendingLabel="Création…">Créer le tableau</SubmitButton>
                </div>
              </form>
            </>
          ) : (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle>Nouveau modèle de préremplissage</TactileDialogTitle>
                <TactileDialogDescription>Les colonnes que vous voulez retrouver dans vos prochains tableaux (sans données).</TactileDialogDescription>
              </TactileDialogHeader>
              <form key="modele" action={templateAction} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="modele-nom">Nom du modèle</Label>
                  <Input id="modele-nom" name="name" required maxLength={100} placeholder="ex. Plan de table" autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="modele-colonnes">Colonnes</Label>
                  <Textarea id="modele-colonnes" name="columns" required rows={5} placeholder={'Une colonne par ligne, par exemple :\nTable\nInvité\nMenu\nAllergies'} />
                  <p className="text-muted-foreground text-xs">Une par ligne, ou séparées par des virgules (26 au plus).</p>
                </div>
                {templateState.error && <p role="alert" className="text-destructive text-sm">{templateState.error}</p>}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setView('tableau')}>Retour</Button>
                  <SubmitButton pendingLabel="Enregistrement…">Enregistrer le modèle</SubmitButton>
                </div>
              </form>
            </>
          )}
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}
