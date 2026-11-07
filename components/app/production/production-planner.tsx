'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ChefHat, Loader2, Plus, Send, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { proposeProductionAction, sendProductionAction, type ProductionState } from '@/app/(app)/dashboard/taches/production-actions';
import { ActionNotice, type MemberOption } from '@/components/app/production/task-forms';

type Row = { key: string; title: string; description: string; assigneeId: number | null };
type QuoteOption = { id: number; status: string; createdAt: string };

/** La personne à qui confier les recettes par défaut : un membre au métier de cuisine, sinon un autre membre, sinon soi. */
function defaultCook(members: MemberOption[], me: number): number | null {
  return members.find((member) => member.job && /cuisin|chef|pâtiss|patiss|traiteur/i.test(member.job))?.userId
    ?? members.find((member) => member.userId !== me)?.userId ?? me;
}

let counter = 0;
const newKey = () => `ligne-${++counter}`;

/**
 * « Préparer la production » : l'IA établit la liste des recettes à partir du devis validé ; la coordination la relit,
 * confie chaque tâche et l'envoie. Chaque personne la reçoit en direct et n'a plus qu'à indiquer son temps.
 */
export function ProductionPlanner({ leadId, quotes, members, me, weddingDate }: {
  leadId: number; quotes: QuoteOption[]; members: MemberOption[]; me: number; weddingDate: string | null;
}) {
  const router = useRouter();
  const preferred = quotes.find((quote) => quote.status === 'SIGNÉ') ?? quotes[0];
  const [quoteId, setQuoteId] = React.useState<number | null>(preferred?.id ?? null);
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [notes, setNotes] = React.useState<string[]>([]);
  const [deadline, setDeadline] = React.useState('');
  const [busy, setBusy] = React.useState<'liste' | 'envoi' | null>(null);
  const [state, setState] = React.useState<ProductionState>({});
  const cook = defaultCook(members, me);

  if (!quotes.length) return <p className="text-muted-foreground text-sm">Créez d’abord un devis : la liste des recettes en est tirée.</p>;

  const propose = async () => {
    if (!quoteId) return;
    setBusy('liste');
    setState({});
    const proposal = await proposeProductionAction(quoteId);
    setBusy(null);
    if (!proposal.ok) return setState({ error: proposal.error });
    setRows(proposal.tasks.map((task) => ({ key: newKey(), title: task.title, description: task.detail ?? '', assigneeId: cook })));
    setNotes(proposal.checks);
  };

  const send = async () => {
    if (!rows || !quoteId) return;
    const tasks = rows.filter((row) => row.title.trim()).map((row) => ({ title: row.title.trim(), description: row.description.trim(), assigneeId: row.assigneeId }));
    if (!tasks.length) return setState({ error: 'Ajoutez au moins une tâche.' });
    setBusy('envoi');
    const result = await sendProductionAction({ leadId, quoteId, deadline: deadline || null, tasks });
    setBusy(null);
    setState(result);
    if (!result.error) {
      setRows(null);
      setNotes([]);
      router.refresh();
    }
  };

  const update = (key: string, patch: Partial<Row>) => setRows((list) => list?.map((row) => row.key === key ? { ...row, ...patch } : row) ?? null);

  return (
    <div className="space-y-4">
      {!rows ? (
        <div className="flex flex-wrap items-end gap-3">
          {quotes.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor={`devis-production-${leadId}`} className="text-xs">À partir du devis</Label>
              <Select id={`devis-production-${leadId}`} value={quoteId ?? ''} onChange={(event) => setQuoteId(Number(event.target.value))} className="h-9 w-auto">
                {quotes.map((quote) => <option key={quote.id} value={quote.id}>N° {quote.id} — {quote.status === 'SIGNÉ' ? 'signé' : quote.status.toLowerCase()} — {new Date(quote.createdAt).toLocaleDateString('fr-FR')}</option>)}
              </Select>
            </div>
          )}
          <Button type="button" onClick={propose} disabled={busy !== null}>
            {busy === 'liste' ? <><Loader2 className="animate-spin" /> L’IA lit le devis…</> : <><Sparkles /> Préparer la liste des recettes</>}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.length > 0 && <ul className="text-warning space-y-1 text-xs">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
          <ul className="space-y-3" aria-label="Tâches à envoyer">
            {rows.map((row, index) => (
              <li key={row.key} className="space-y-2 rounded-xl border p-3">
                <div className="flex items-start gap-2">
                  <ChefHat className="text-muted-foreground mt-2 size-4 shrink-0" aria-hidden />
                  <Input value={row.title} onChange={(event) => update(row.key, { title: event.target.value })} aria-label={`Tâche ${index + 1}`} maxLength={200} className="h-9" />
                  <Button type="button" size="icon" variant="ghost" aria-label={`Retirer ${row.title || `la tâche ${index + 1}`}`} onClick={() => setRows((list) => list?.filter((item) => item.key !== row.key) ?? null)}><X /></Button>
                </div>
                <Textarea value={row.description} onChange={(event) => update(row.key, { description: event.target.value })} aria-label={`Précisions pour ${row.title || `la tâche ${index + 1}`}`} rows={2} maxLength={4000} placeholder="Quantités, précisions…" />
                <Select value={row.assigneeId ?? ''} onChange={(event) => update(row.key, { assigneeId: event.target.value ? Number(event.target.value) : null })} aria-label={`Confier ${row.title || `la tâche ${index + 1}`} à`} className="h-9 w-auto">
                  <option value="">À confier plus tard</option>
                  {members.map((member) => <option key={member.userId} value={member.userId}>{member.name}{member.userId === me ? ' (vous)' : ''}{member.job ? ` — ${member.job}` : ''}</option>)}
                </Select>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" size="sm" onClick={() => setRows((list) => [...(list ?? []), { key: newKey(), title: '', description: '', assigneeId: cook }])}><Plus /> Ajouter une tâche</Button>
          <div className="space-y-1.5">
            <Label htmlFor={`echeance-production-${leadId}`} className="text-xs">Tout terminer pour</Label>
            <Input id={`echeance-production-${leadId}`} type="datetime-local" step={900} value={deadline} onChange={(event) => setDeadline(event.target.value)} className="h-9 w-auto" />
            <p className="text-muted-foreground text-xs">{weddingDate ? 'Vide : le jour du mariage à midi.' : 'Le mariage n’a pas de date : donnez une échéance pour que les tâches se placent avant.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={send} disabled={busy !== null}>{busy === 'envoi' ? <><Loader2 className="animate-spin" /> Envoi…</> : <><Send /> Envoyer {rows.length} tâche{rows.length > 1 ? 's' : ''}</>}</Button>
            <Button type="button" variant="ghost" onClick={() => { setRows(null); setNotes([]); }}>Annuler</Button>
          </div>
        </div>
      )}
      <ActionNotice state={state} />
    </div>
  );
}
