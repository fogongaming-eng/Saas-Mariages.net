'use client';

import { useActionState, useEffect, useState } from 'react';
import { Check, ChevronLeft, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandIcon } from '@/components/brand-icon';
import { SubmitButton } from '@/components/submit-button';
import { CATALOG, GROUP_LABELS, type Connection } from '@/lib/connector/catalog';
import { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService } from '@/lib/google/services';
import { addDestinationAction, removeDestinationAction, testDestinationAction, toggleDestinationAction } from './destination-actions';

type GoogleInfo = { email: string; services: string[]; reconnectHref: string | null };
type Item = { id: number; kind: string; label: string; enabled: boolean; google?: GoogleInfo };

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

const GOOGLE_HINTS: Record<GoogleService, string> = {
  calendar: 'Une date bloquée dans votre agenda pour chaque demande.',
  sheets: 'Une ligne de suivi par demande, dans un tableur créé pour vous.',
  docs: 'Un compte rendu par demande, dans un document créé pour vous.',
};

function GoogleConnect({ entry, ready, onBack }: { entry: Connection; ready: boolean; onBack: () => void }) {
  const [checked, setChecked] = useState<GoogleService[]>(['calendar']);
  const toggle = (service: GoogleService) => setChecked((current) => (current.includes(service) ? current.filter((item) => item !== service) : [...current, service]));
  return (
    <form action="/api/google/start" method="get" className="space-y-5 rounded-2xl border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind={entry.kind} />
        <div>
          <h3 className="text-lg font-semibold">Connecter Google</h3>
          <p className="text-muted-foreground text-sm">{entry.tagline} · <span className="font-medium">{entry.cost}</span></p>
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Que voulez-vous relier ?</legend>
        {SERVICE_KEYS.map((service) => (
          <label key={service} className="hover:bg-muted flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors">
            <input type="checkbox" name="services" value={service} checked={checked.includes(service)} onChange={() => toggle(service)} className="accent-primary mt-1 size-4" />
            <span><span className="block text-sm font-medium">{GOOGLE_SERVICES[service].label}</span><span className="text-muted-foreground block text-xs">{GOOGLE_HINTS[service]}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="text-muted-foreground text-xs">Google vous demandera seulement l’accès aux services cochés. Aumatly n’accède jamais à votre boîte Gmail. Vous pouvez retirer l’accès à tout moment avec le bouton « Supprimer » de la connexion.</p>
      {ready ? (
        <Button type="submit" disabled={checked.length === 0}>Connecter mon compte Google</Button>
      ) : (
        <p className="bg-warning/10 rounded-xl px-4 py-3 text-sm">Cette liaison n’est pas encore activée sur ce serveur : l’administrateur doit renseigner <code className="bg-muted rounded px-1">GOOGLE_CLIENT_ID</code> et <code className="bg-muted rounded px-1">GOOGLE_CLIENT_SECRET</code> (voir DEVELOPPEMENT.md).</p>
      )}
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

export function DestinationsPanel({ items, canEdit, connectorReady, googleReady }: { items: Item[]; canEdit: boolean; connectorReady: boolean; googleReady: boolean }) {
  const [selected, setSelected] = useState<Connection | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const label = (kind: string) => CATALOG.find((entry) => entry.kind === kind)?.label ?? kind;
  const needle = query.trim().toLowerCase();
  const matches = (entry: Connection) => !needle || `${entry.label} ${entry.tagline}`.toLowerCase().includes(needle);
  const close = () => { setPicking(false); setQuery(''); };
  return (
    <div className="space-y-5">
      {!connectorReady && (
        <p className="bg-warning/10 text-foreground rounded-xl px-4 py-3 text-sm">
          <strong>Le connecteur est arrêté.</strong> Lancez <code className="bg-muted rounded px-1">npm run demarrer</code> (il démarre tout) — ou ajoutez <code className="bg-muted rounded px-1">CONNECTOR_SECRET</code> dans <code className="bg-muted rounded px-1">.env</code>.
        </p>
      )}
      {items.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <BrandIcon kind={item.kind} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.label}</p>
                  <p className="text-muted-foreground text-xs">{item.google ? (item.google.services.length ? item.google.services.join(' · ') : 'Google') : label(item.kind)}</p>
                  {item.google?.reconnectHref && <p className="text-warning mt-0.5 text-xs font-medium">L’accès Google a été refusé : à reconnecter.</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {item.google?.reconnectHref ? <Button asChild size="sm"><a href={item.google.reconnectHref}>Reconnecter</a></Button> : <TestButton id={item.id} />}
                <form action={toggleDestinationAction}><input type="hidden" name="id" value={item.id} /><Button type="submit" variant={item.enabled ? 'secondary' : 'outline'} size="sm" disabled={!canEdit}>{item.enabled ? <><Check /> Active</> : 'En pause'}</Button></form>
                <form action={removeDestinationAction}><input type="hidden" name="id" value={item.id} /><Button type="submit" variant="ghost" size="icon" aria-label="Supprimer" disabled={!canEdit}><Trash2 /></Button></form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 && !picking && !selected && (
        <p className="text-muted-foreground text-sm">Aucune connexion pour l’instant. C’est facultatif : vous pouvez en ajouter une quand vous voulez.</p>
      )}
      {canEdit && selected && (selected.oneClick
        ? <GoogleConnect key={selected.kind} entry={selected} ready={googleReady} onBack={() => { setSelected(null); close(); }} />
        : <ConnectForm key={selected.kind} entry={selected} onBack={() => { setSelected(null); close(); }} />)}
      {canEdit && !selected && !picking && (
        <Button type="button" variant="outline" onClick={() => setPicking(true)}><Plus /> Ajouter une connexion</Button>
      )}
      {canEdit && !selected && picking && (
        <div className="rounded-2xl border">
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <Search className="text-muted-foreground size-4 shrink-0" />
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher : Google, Discord, WhatsApp…" aria-label="Rechercher une connexion" className="placeholder:text-muted-foreground h-9 w-full bg-transparent text-sm outline-none" />
            <button type="button" onClick={close} aria-label="Fermer" className="text-muted-foreground hover:text-foreground rounded-md p-1"><X className="size-4" /></button>
          </div>
          <div className="max-h-80 overflow-y-auto p-2">
            {(['messagerie', 'google', 'automatisation'] as const).map((group) => {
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
            {!CATALOG.some(matches) && <p className="text-muted-foreground px-3 py-6 text-center text-sm">Aucun résultat pour « {query} ».</p>}
          </div>
        </div>
      )}
    </div>
  );
}
