'use client';

import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronLeft, ExternalLink, Hash, Loader2, Plus, Search, Send, Trash2, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandIcon } from '@/components/brand-icon';
import { IntegrationRow, Integrations } from '@/components/ui/integrations';
import { SubmitButton } from '@/components/submit-button';
import { CATALOG, GROUP_LABELS, type Connection } from '@/lib/connector/catalog';
import { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService } from '@/lib/google/services';
import { CHANNELS, OUTBOUND } from '@/lib/messaging/channels';
import {
  addDestinationAction, createTelegramLinkAction, removeDestinationAction, telegramLinkStatusAction, testDestinationAction, toggleDestinationAction,
  type TelegramLinkState,
} from './destination-actions';

type GoogleInfo = { email: string; services: string[]; reconnectHref: string | null };
type Item = { id: number; kind: string; label: string; enabled: boolean; google?: GoogleInfo };

// Les trois liaisons « en un clic » affichées d'emblée ; tout le reste est dans « Autres applications ».
const FEATURED = ['google', 'telegram', 'discord'] as const;
const FEATURED_TITLES: Record<string, string> = { google: 'Google Agenda, Sheets et Docs' };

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

function ConnectHeader({ entry, title, onBack }: { entry: Connection; title: string; onBack: () => void }) {
  return (
    <>
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind={entry.kind} />
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-muted-foreground text-sm">{entry.tagline} · <span className="font-medium">{entry.cost}</span></p>
        </div>
      </div>
    </>
  );
}

function NotReady({ entry, variables, onManual }: { entry: Connection; variables: string[]; onManual: () => void }) {
  return (
    <div className="space-y-3">
      <p className="bg-warning/10 rounded-xl px-4 py-3 text-sm">
        La liaison {entry.label} en un clic n’est pas encore activée sur ce serveur : l’administrateur doit renseigner{' '}
        {variables.map((v, i) => <span key={v}>{i > 0 && ', '}<code className="bg-muted rounded px-1">{v}</code></span>)} (voir DEVELOPPEMENT.md).
      </p>
      <button type="button" onClick={onManual} className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4">Utiliser la méthode manuelle</button>
    </div>
  );
}

/** Telegram : un bouton, l'application s'ouvre, « Démarrer », et le robot Aumatly fait le reste. */
function TelegramConnect({ entry, ready, onBack, onManual }: { entry: Connection; ready: boolean; onBack: () => void; onManual: () => void }) {
  const router = useRouter();
  const [link, setLink] = useState<TelegramLinkState | null>(null);
  const [opened, setOpened] = useState(false);
  const [status, setStatus] = useState<'waiting' | 'linked' | 'expired'>('waiting');
  const [label, setLabel] = useState('');
  const [pending, start] = useTransition();
  const created = useRef(false);

  const newLink = () => start(async () => { setStatus('waiting'); setOpened(false); setLink(await createTelegramLinkAction()); });
  useEffect(() => { if (ready && !created.current) { created.current = true; newLink(); } }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dès que Telegram a été ouvert, on attend la liaison, sans rien demander au prestataire.
  useEffect(() => {
    if (!opened || !link?.linkId || status !== 'waiting') return;
    const timer = setInterval(async () => {
      const result = await telegramLinkStatusAction(link.linkId!);
      if (result.status === 'linked') { setLabel(result.label); setStatus('linked'); router.refresh(); }
      if (result.status === 'expired') setStatus('expired');
    }, 2000);
    return () => clearInterval(timer);
  }, [opened, link?.linkId, status, router]);

  useEffect(() => { if (status === 'linked') { const t = setTimeout(onBack, 4000); return () => clearTimeout(t); } }, [status, onBack]);

  return (
    <div className="space-y-5 rounded-2xl border p-5">
      <ConnectHeader entry={entry} title="Connecter Telegram" onBack={onBack} />
      {!ready ? <NotReady entry={entry} variables={['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME']} onManual={onManual} />
        : link?.error ? <p className="text-destructive text-sm" role="alert">{link.error}</p>
        : status === 'linked' ? (
          <div className="bg-success/10 flex items-start gap-3 rounded-xl px-4 py-3 text-sm" role="status">
            <Check className="text-success mt-0.5 size-4 shrink-0" />
            <span><strong>Telegram est relié</strong> ({label}). Aumatly vient de vous écrire : choisissez dans Telegram les messages que vous voulez recevoir.</span>
          </div>
        ) : (
          <>
            <ol className="text-muted-foreground grid gap-2 text-sm sm:grid-cols-3">
              {['Ouvrez Telegram avec le bouton', 'Appuyez sur « Démarrer »', 'C’est tout : Aumatly vous guide'].map((step, index) => (
                <li key={step} className="bg-muted/50 flex items-center gap-2 rounded-xl px-3 py-2.5"><span className="bg-background text-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>{step}</li>
              ))}
            </ol>
            <div className="grid gap-3 sm:grid-cols-2">
              <a href={link?.privateUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} aria-disabled={!link?.privateUrl || pending}
                className="hover:border-primary bg-background group flex flex-col gap-1 rounded-xl border p-4 transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50">
                <span className="flex items-center gap-2 text-sm font-semibold"><Send className="text-primary size-4" /> Dans une conversation privée <span className="bg-accent text-accent-foreground rounded-full px-2 py-0.5 text-[11px] font-medium">Recommandé</span></span>
                <span className="text-muted-foreground text-xs">Le plus simple : Aumatly vous écrit directement.</span>
                <span className="text-primary mt-2 inline-flex items-center gap-1 text-sm font-medium">Ouvrir Telegram <ExternalLink className="size-3.5" /></span>
              </a>
              <a href={link?.groupUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} aria-disabled={!link?.groupUrl || pending}
                className="hover:border-primary bg-background flex flex-col gap-1 rounded-xl border p-4 transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50">
                <span className="flex items-center gap-2 text-sm font-semibold"><Users className="text-primary size-4" /> Dans un groupe, rangé par salons</span>
                <span className="text-muted-foreground text-xs">Un sujet par type : {CHANNELS.map((c) => c.label).join(', ')}. Pratique à plusieurs.</span>
                <span className="text-primary mt-2 inline-flex items-center gap-1 text-sm font-medium">Choisir un groupe <ExternalLink className="size-3.5" /></span>
              </a>
            </div>
            {opened && status === 'waiting' && (
              <p className="text-muted-foreground flex items-center gap-2 text-sm" role="status"><Loader2 className="size-4 animate-spin" /> En attente de Telegram… appuyez sur « Démarrer ».</p>
            )}
            {status === 'expired' && (
              <p className="text-sm">Ce lien a expiré. <button type="button" onClick={newLink} className="text-primary font-medium underline underline-offset-4">Obtenir un nouveau lien</button></p>
            )}
            <p className="text-muted-foreground text-xs">Les messages viennent du robot officiel « Aumatly ». Aucun code à copier, et vous pouvez le déconnecter à tout moment avec « Supprimer ».</p>
          </>
        )}
    </div>
  );
}

/** Discord : choisir son serveur, accepter, et le robot Aumatly crée lui-même ses salons. */
function DiscordConnect({ entry, ready, onBack, onManual }: { entry: Connection; ready: boolean; onBack: () => void; onManual: () => void }) {
  return (
    <div className="space-y-5 rounded-2xl border p-5">
      <ConnectHeader entry={entry} title="Connecter Discord" onBack={onBack} />
      {!ready ? <NotReady entry={entry} variables={['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN']} onManual={onManual} /> : (
        <>
          <div className="bg-muted/50 rounded-xl p-4">
            <p className="text-sm font-medium">Ce qu’Aumatly va créer sur votre serveur</p>
            <p className="text-muted-foreground mt-1 text-xs">Une catégorie « Aumatly » et un salon par type de message, chacun avec une explication épinglée.</p>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {OUTBOUND.map((channel) => (
                <li key={channel.key} className="bg-background flex items-center gap-2 rounded-lg px-3 py-2 text-sm"><Hash className="text-muted-foreground size-3.5" />{channel.discordName}</li>
              ))}
            </ul>
          </div>
          <p className="text-muted-foreground text-xs">Discord vous demandera de choisir le serveur et d’accepter. Aumatly ne demande que les droits utiles (voir et créer ses salons, écrire, épingler) : jamais d’administration ni de modération. « Supprimer » le fait quitter votre serveur.</p>
          <Button asChild><a href="/api/discord/start">Connecter Discord</a></Button>
        </>
      )}
    </div>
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

export function DestinationsPanel({ items, canEdit, connectorReady, googleReady, telegramReady, discordReady }: {
  items: Item[]; canEdit: boolean; connectorReady: boolean; googleReady: boolean; telegramReady: boolean; discordReady: boolean;
}) {
  const [selected, setSelected] = useState<Connection | null>(null);
  const [manual, setManual] = useState(false);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const label = (kind: string) => CATALOG.find((entry) => entry.kind === kind)?.label ?? kind;
  const needle = query.trim().toLowerCase();
  const matches = (entry: Connection) => !needle || `${entry.label} ${entry.tagline}`.toLowerCase().includes(needle);
  const close = () => { setPicking(false); setQuery(''); };
  const featured = FEATURED.map((kind) => CATALOG.find((entry) => entry.kind === kind)!).filter(Boolean);
  return (
    <Integrations
      title="Vos intégrations"
      description="Reliez vos outils en un clic : à chaque demande, réponse prête ou relance, Aumatly vous prévient au bon endroit."
    >
      {!connectorReady && (
        <p className="bg-warning/10 text-foreground rounded-lg px-4 py-3 text-sm">
          <strong>Le connecteur est arrêté.</strong> Lancez <code className="bg-muted rounded px-1">npm run demarrer</code> (il démarre tout) — ou ajoutez <code className="bg-muted rounded px-1">CONNECTOR_SECRET</code> dans <code className="bg-muted rounded px-1">.env</code>.
        </p>
      )}
      {canEdit && selected && (() => {
        const back = () => { setSelected(null); setManual(false); close(); };
        if (!manual && selected.oneClick === 'google') return <GoogleConnect key={selected.kind} entry={selected} ready={googleReady} onBack={back} />;
        if (!manual && selected.oneClick === 'telegram') return <TelegramConnect key={selected.kind} entry={selected} ready={telegramReady} onBack={back} onManual={() => setManual(true)} />;
        if (!manual && selected.oneClick === 'discord') return <DiscordConnect key={selected.kind} entry={selected} ready={discordReady} onBack={back} onManual={() => setManual(true)} />;
        return <ConnectForm key={selected.kind} entry={selected} onBack={back} />;
      })()}
      {!selected && !picking && (
        <>
          {featured.map((entry) => (
            <IntegrationRow
              key={entry.kind}
              icon={<BrandIcon kind={entry.kind === 'google' ? 'google' : entry.kind} className="size-8 rounded-md" />}
              title={FEATURED_TITLES[entry.kind] ?? entry.label}
              description={entry.tagline}
              connected={items.some((item) => item.kind === entry.kind && item.enabled)}
              onConnect={() => setSelected(entry)}
              disabled={!canEdit}
            />
          ))}
          <IntegrationRow
            icon={(
              <span className="flex -space-x-2">
                {['whatsapp', 'slack', 'ntfy'].map((kind) => <BrandIcon key={kind} kind={kind} className="ring-card size-8 rounded-md ring-2" />)}
              </span>
            )}
            title="Autres applications"
            description="WhatsApp, Slack, Teams, notification téléphone, SMS, webhook…"
            connectLabel="Parcourir"
            onConnect={() => setPicking(true)}
            disabled={!canEdit}
          />
        </>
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
      {items.length > 0 && !selected && !picking && (
        <div className="mt-3 space-y-2">
          <p className="text-sm font-medium">Vos connexions actives</p>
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
        </div>
      )}
    </Integrations>
  );
}
