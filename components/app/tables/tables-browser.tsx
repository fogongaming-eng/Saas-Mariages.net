'use client';

import { useActionState, useEffect, useMemo, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { AlertTriangle, ExternalLink, MoreVertical, Pencil, RefreshCw, Search, Sparkles, Table2, Trash2, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/app/list-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import {
  acceptProposalAction, declineProposalAction, renameTableAction, trashTableAction, type TableActionState,
} from '@/app/(app)/dashboard/tableur/actions';
import type { SheetTemplate, TableEntry, TableProposal } from '@/lib/sheets/tables';
import { NewTableButton, type PrefillSource } from './new-table-dialog';
import { SheetLogo } from './sheet-logo';

const TIME_ZONE = 'Europe/Paris';
const noop = () => () => {};
const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR');
const dayKey = (date: Date) => new Intl.DateTimeFormat('fr-CA', { timeZone: TIME_ZONE }).format(date);
const hour = (date: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' }).format(date);

/** « Modifié aujourd'hui à 14:05 par vous », « Modifié le 3 nov. » : à l'heure de Paris, identique au serveur et à l'écran. */
export function modifiedLabel(table: Pick<TableEntry, 'modifiedAt' | 'lastEditor'>, now: Date): string {
  if (!table.modifiedAt) return 'Date de modification inconnue';
  const date = new Date(table.modifiedAt);
  const when = dayKey(date) === dayKey(now)
    ? `aujourd’hui à ${hour(date)}`
    : `le ${new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: date.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric' }).format(date)}`;
  return `Modifié ${when}${table.lastEditor ? ` par ${table.lastEditor}` : ''}`;
}

const href = (id: string) => `/dashboard/tableur?id=${encodeURIComponent(id)}`;

function Notice({ state }: { state: TableActionState }) {
  if (state.error) return <p role="alert" className="text-destructive text-sm">{state.error}</p>;
  if (state.success) return <p role="status" className="text-success text-sm">{state.success}</p>;
  return null;
}

/** « Voulez-vous créer le tableau … ? » : rien n'est créé sans « Créer le tableau ». */
function ProposalCard({ proposal, onDone }: { proposal: TableProposal; onDone: (result: TableActionState) => void }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<TableActionState | null>(null);
  const run = (accept: boolean) => start(async () => {
    const outcome = await (accept ? acceptProposalAction(proposal.source) : declineProposalAction(proposal.source));
    setResult(outcome);
    // La proposition quitte la liste dès que la page se met à jour : le résultat s'affiche au-dessus.
    if (!outcome.error) onDone(outcome);
  });
  return (
    <li className="bg-card flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center">
      <Sparkles className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Voulez-vous créer le tableau « {proposal.title} » ?</p>
        <p className="text-muted-foreground text-xs">{proposal.description} Aumatly le remplit avec vos {proposal.countLabel} et le tient à jour tout seul.</p>
        {result?.error && <p role="alert" className="text-destructive mt-1 text-sm">{result.error}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(true)}>{pending ? 'Création…' : 'Créer le tableau'}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(false)}>Non merci</Button>
      </div>
    </li>
  );
}

function RenameDialog({ table, onClose }: { table: TableEntry; onClose: () => void }) {
  const [state, action] = useActionState(renameTableAction, {});
  useEffect(() => { if (state.success) onClose(); }, [state, onClose]);
  return (
    <TactileDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Renommer le tableau</TactileDialogTitle>
          <TactileDialogDescription>Le nouveau nom s’applique aussi dans votre Google Drive.</TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={table.id} />
          <div className="space-y-1.5">
            <Label htmlFor="renommer-tableau">Nom du tableau</Label>
            <Input id="renommer-tableau" name="name" defaultValue={table.name} required maxLength={200} autoFocus />
          </div>
          <Notice state={state} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            <SubmitButton pendingLabel="Enregistrement…">Renommer</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}

function TrashDialog({ table, onClose, onDone }: { table: TableEntry; onClose: () => void; onDone: (message: string) => void }) {
  const [state, action] = useActionState(trashTableAction, {});
  useEffect(() => { if (state.success) onDone(state.success); }, [state, onDone]);
  return (
    <TactileDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <TactileDialogContent role="alertdialog" className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Supprimer « {table.name} » ?</TactileDialogTitle>
          <TactileDialogDescription>
            Il part dans la corbeille de votre Google Drive, récupérable pendant 30 jours.{table.managed ? ' Aumatly cessera de le tenir à jour.' : ''}
          </TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={table.id} />
          <Notice state={state} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            <SubmitButton variant="destructive" pendingLabel="Suppression…"><Trash2 /> Supprimer</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}

function TableRow({ table, now, canManage, onRename, onTrash }: {
  table: TableEntry; now: Date; canManage: boolean; onRename: () => void; onTrash: () => void;
}) {
  // Le menu n'existe qu'une fois la page chargée (identifiants Radix identiques au serveur et à l'écran).
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const trigger = (
    <Button variant="ghost" size="icon" className="size-8" aria-label={`Actions pour ${table.name}`}>
      <MoreVertical className="size-4" aria-hidden />
    </Button>
  );
  const synced = table.managed?.syncedAt ? new Date(table.managed.syncedAt) : null;
  const marks = (
    <span className="mt-1 flex flex-wrap gap-1">
      {table.managed && (table.managed.error
        ? <Badge variant="warning" title={table.managed.error}><AlertTriangle aria-hidden /> Mise à jour en attente</Badge>
        : <Badge variant="success" title={synced ? `Mis à jour ${dayKey(synced) === dayKey(now) ? `à ${hour(synced)}` : `le ${new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' }).format(synced)}`}` : undefined}><RefreshCw aria-hidden /> Tenu à jour</Badge>)}
      {table.aumatly && <Badge variant="secondary"><Sparkles aria-hidden /> Rempli par Aumatly</Badge>}
      {table.owner && <Badge variant="muted" title={`Partagé par ${table.owner}`}><Users aria-hidden /> Partagé</Badge>}
    </span>
  );
  return (
    <ListRow
      id={`tableau-${table.id}`}
      href={href(table.id)}
      title={table.name}
      leading={<SheetLogo className="h-7 w-6" />}
      meta={<>{modifiedLabel(table, now)}{(table.managed || table.aumatly || table.owner) && marks}</>}
      actions={mounted ? (
        // Non modal : un dialogue (renommer, supprimer) peut s'ouvrir juste après, sans bloquer la page.
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem asChild><Link href={href(table.id)}>Ouvrir</Link></DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(table.id)}/edit`} target="_blank" rel="noreferrer">
                Ouvrir dans Google Sheets <ExternalLink className="ml-auto size-3.5" aria-hidden />
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onRename}><Pencil className="size-4" aria-hidden /> Renommer</DropdownMenuItem>
            {canManage && !table.aumatly && (
              <DropdownMenuItem onSelect={onTrash} className="text-destructive focus:text-destructive"><Trash2 className="size-4" aria-hidden /> Supprimer</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : trigger}
    />
  );
}

/**
 * Les tableaux, comme des fichiers : logo de tableau, nom, date ; ouvrir, renommer, supprimer (après confirmation).
 * En tête, ce qu'Aumatly propose de créer, et « + Nouveau tableau ».
 */
export function TablesBrowser({ tables, proposals, sources, templates, canManage, notice, now: nowIso }: {
  tables: TableEntry[];
  proposals: TableProposal[];
  sources: PrefillSource[];
  templates: SheetTemplate[];
  canManage: boolean;
  notice: string | null;
  now: string;
}) {
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState<TableEntry | null>(null);
  const [trashing, setTrashing] = useState<TableEntry | null>(null);
  const [done, setDone] = useState<TableActionState | null>(null);
  const found = useMemo(() => {
    const needle = fold(query.trim());
    return needle ? tables.filter((table) => fold(table.name).includes(needle)) : tables;
  }, [tables, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un tableau" aria-label="Rechercher un tableau" className="pl-9" />
        </div>
        <NewTableButton sources={sources} templates={templates} size="default" />
      </div>
      {notice && <p className="text-warning flex items-center gap-2 text-sm"><AlertTriangle className="size-4 shrink-0" aria-hidden /> {notice}</p>}
      {done?.success && (
        <p role="status" className="text-success flex flex-wrap items-center gap-x-2 text-sm">
          {done.success}
          {done.openId && <Link href={href(done.openId)} className="text-foreground font-medium underline underline-offset-4">Ouvrir le tableau</Link>}
        </p>
      )}

      {canManage && proposals.length > 0 && (
        <section aria-label="Propositions d’Aumatly" className="space-y-2">
          <ul className="space-y-2">{proposals.map((proposal) => <ProposalCard key={proposal.source} proposal={proposal} onDone={setDone} />)}</ul>
        </section>
      )}

      {tables.length === 0 ? (
        <EmptyState
          icon={Table2}
          title="Aucun tableau pour l’instant"
          action={<NewTableButton sources={sources} templates={templates} label="Créer un tableau" variant="outline" />}
        >
          Créez-en un vide, ou prérempli avec vos clients, vos devis, vos prestations ou les tâches de l’équipe.
        </EmptyState>
      ) : (
        <section aria-label="Vos tableaux" className="space-y-2">
          <h2 className="text-muted-foreground flex items-center gap-2 px-1 text-sm font-medium">
            Vos tableaux <span className="text-subtle-foreground tabular-nums">{tables.length}</span>
          </h2>
          {found.length === 0
            ? <p className="text-muted-foreground rounded-xl border px-4 py-8 text-center text-sm">Aucun tableau ne correspond à « {query} ».</p>
            : (
              <ul className="bg-card divide-border-subtle divide-y overflow-hidden rounded-xl border">
                {found.map((table) => (
                  <TableRow key={table.id} table={table} now={now} canManage={canManage} onRename={() => setRenaming(table)} onTrash={() => setTrashing(table)} />
                ))}
              </ul>
            )}
        </section>
      )}

      {renaming && <RenameDialog key={renaming.id} table={renaming} onClose={() => setRenaming(null)} />}
      {trashing && <TrashDialog key={trashing.id} table={trashing} onClose={() => setTrashing(null)} onDone={(message) => { setTrashing(null); setDone({ success: message }); }} />}
    </div>
  );
}
