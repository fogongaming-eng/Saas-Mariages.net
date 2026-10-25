'use client';

import { useActionState, useEffect, useState } from 'react';
import { Check, ChevronLeft, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandIcon } from '@/components/brand-icon';
import { SubmitButton } from '@/components/submit-button';
import { CATALOG, GROUP_LABELS, type Connection } from '@/lib/connector/catalog';
import { addDestinationAction, removeDestinationAction, testDestinationAction, toggleDestinationAction } from './destination-actions';
import { DiscordOneClick, TelegramOneClick } from './one-click';

type Item = { id: number; kind: string; label: string; enabled: boolean };

function TestButton({ id }: { id: number }) {
  const [state, action] = useActionState(testDestinationAction, {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="outline" size="sm" pendingLabel="Envoi…"><Send /> Tester</SubmitButton>
      {state.success && <span className="text-success text-xs">{state.success}</span>}
      {state.error && <span className="text-destructive text-xs">{state.error}</span>}
    </form>
  );
}

function ConnectForm({ entry, onBack }: { entry: Connection; onBack: () => void }) {
  const [state, action] = useActionState(addDestinationAction, {});
  useEffect(() => { if (state.success && !state.error) { const t = setTimeout(onBack, 1800); return () => clearTimeout(t); } }, [state, onBack]);
  return (
    <form action={action} className="space-y-5 rounded-2xl border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind={entry.kind} />
        <div>
          <h3 className="text-lg font-semibold">Connecter {entry.label}</h3>
          <p className="text-muted-foreground text-sm">{entry.tagline} · <span className="font-medium">{entry.cost}</span></p>
        </div>
      </div>
      <ol className="bg-muted/50 list-decimal space-y-1.5 rounded-xl py-3 pr-4 pl-8 text-sm">{entry.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      <input type="hidden" name="kind" value={entry.kind} />
      <div className="grid gap-4 sm:grid-cols-2">
        {entry.fields.map((field) => (
          <div key={field.name} className="space-y-2">
            <Label htmlFor={`f-${field.name}`}>{field.label}{field.optional && <span className="text-muted-foreground font-normal"> (facultatif)</span>}</Label>
            <Input id={`f-${field.name}`} name={field.name} type={field.secret ? 'password' : 'text'} placeholder={field.placeholder} required={!field.optional} autoComplete="off" />
          </div>
        ))}
      </div>
      {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
      {state.success && <p className="text-success text-sm">{state.success}</p>}
      <SubmitButton pendingLabel="Connexion…">Connecter et envoyer un test</SubmitButton>
    </form>
  );
}

export function DestinationsPanel({ items, canEdit, oneClick = { telegram: false, discord: false } }: { items: Item[]; canEdit: boolean; oneClick?: { telegram: boolean; discord: boolean } }) {
  const [selected, setSelected] = useState<Connection | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const label = (kind: string) => CATALOG.find((entry) => entry.kind === kind)?.label ?? kind;
  const needle = query.trim().toLowerCase();
  const matches = (entry: Connection) => !needle || `${entry.label} ${entry.tagline}`.toLowerCase().includes(needle);
  const close = () => { setPicking(false); setQuery(''); };
  return (
    <div className="space-y-5">
      {items.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <BrandIcon kind={item.kind} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.label}</p>
                  <p className="text-muted-foreground text-xs">{label(item.kind)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <TestButton id={item.id} />
                <form action={toggleDestinationAction}><input type="hidden" name="id" value={item.id} /><Button type="submit" variant={item.enabled ? 'secondary' : 'outline'} size="sm" disabled={!canEdit}>{item.enabled ? <><Check /> Active</> : 'En pause'}</Button></form>
                <form action={removeDestinationAction}><input type="hidden" name="id" value={item.id} /><Button type="submit" variant="ghost" size="icon" aria-label="Supprimer" disabled={!canEdit}><Trash2 /></Button></form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 && !picking && !selected && (
        <p className="text-muted-foreground text-sm">Aucune pour l’instant. C’est facultatif : les notifications restent toujours visibles dans Aumatly (« À traiter »).</p>
      )}
      {canEdit && selected && (
        selected.kind === 'telegram' && oneClick.telegram ? <TelegramOneClick onBack={() => { setSelected(null); close(); }} />
          : selected.kind === 'discord' && oneClick.discord ? <DiscordOneClick onBack={() => { setSelected(null); close(); }} />
            : <ConnectForm key={selected.kind} entry={selected} onBack={() => { setSelected(null); close(); }} />
      )}
      {canEdit && !selected && !picking && (
        <Button type="button" variant="outline" onClick={() => setPicking(true)}><Plus /> Ajouter une connexion</Button>
      )}
      {canEdit && !selected && picking && (
        <div className="rounded-2xl border">
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <Search className="text-muted-foreground size-4 shrink-0" />
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher : Telegram, Discord, WhatsApp…" aria-label="Rechercher une connexion" className="placeholder:text-muted-foreground h-9 w-full bg-transparent text-sm outline-none" />
            <button type="button" onClick={close} aria-label="Fermer" className="text-muted-foreground hover:text-foreground rounded-md p-1"><X className="size-4" /></button>
          </div>
          <div className="max-h-80 overflow-y-auto p-2">
            {(['messagerie', 'automatisation'] as const).map((group) => {
              const entries = CATALOG.filter((entry) => entry.group === group && matches(entry));
              if (entries.length === 0) return null;
              return (
                <div key={group} className="mb-1">
                  <p className="text-muted-foreground px-2 pt-2 pb-1 text-xs font-medium">{GROUP_LABELS[group]}</p>
                  {entries.map((entry) => {
                    const count = items.filter((item) => item.kind === entry.kind).length;
                    return (
                      <button key={entry.kind} type="button" onClick={() => setSelected(entry)} className="hover:bg-muted flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors">
                        <BrandIcon kind={entry.kind} className="size-9" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 text-sm font-medium">{entry.label}{count > 0 && <span className="bg-success/15 text-success rounded-full px-2 py-0.5 text-[11px] font-medium">{count} connecté{count > 1 ? 's' : ''}</span>}</span>
                          <span className="text-muted-foreground block truncate text-xs">{entry.tagline}</span>
                        </span>
                        <span className="text-muted-foreground shrink-0 text-xs">{entry.cost}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {!CATALOG.some((entry) => entry.group !== 'google' && matches(entry)) && <p className="text-muted-foreground px-3 py-6 text-center text-sm">Aucun résultat pour « {query} ».</p>}
          </div>
        </div>
      )}
    </div>
  );
}
