'use client';

import { createContext, useActionState, useContext, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronLeft, ExternalLink, Hash, Loader2, MoreHorizontal, Pause, Play, Plus, RefreshCw, Search, Send, Trash2, Users, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandIcon } from '@/components/brand-icon';
import { IntegrationRow, Integrations } from '@/components/ui/integrations';

/** Détail technique (variables du serveur, commandes) : montré au fondateur seulement, jamais aux prestataires. */
const TechnicalContext = createContext(false);

function NotOpenYet({ label }: { label: string }) {
  return <p className="bg-muted rounded-lg px-4 py-3 text-sm">La liaison {label} n’est pas encore ouverte sur votre espace. Elle arrive très bientôt : vous pourrez la faire ici, en un clic.</p>;
}
import { SubmitButton } from '@/components/submit-button';
import { CATALOG, GROUP_LABELS, type Connection } from '@/lib/connector/catalog';
import { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService } from '@/lib/google/services';
import { CHANNELS } from '@/lib/messaging/channels';
import { DISCORD_EVENT_OPTIONS, type DiscordEventRoutes, type DiscordGuildCandidate, type DiscordGuildChannel } from '@/lib/messaging/discord-shared';
import {
  addDestinationAction, configureDiscordRoutesAction, createTelegramLinkAction, inspectDiscordGuildAction, removeDestinationAction, telegramLinkStatusAction, testDestinationAction, toggleDestinationAction,
  type TelegramLinkState,
} from './destination-actions';

/**
 * `complete` faux : liaison d'avant « tout en une fois », limitée à quelques applications, à compléter en un clic.
 * `addHref` : ajoute les applications qui manquent (aussi celles décochées un jour sur l'écran de Google).
 */
type GoogleInfo = { email: string; services: string[]; missing: string[]; complete: boolean; reconnectHref: string | null; addHref: string | null };
type DiscordInfo = {
  guildName: string;
  guildCandidates: DiscordGuildCandidate[];
  channels: DiscordGuildChannel[];
  routes: DiscordEventRoutes;
  stage: 'choose_guild' | 'channels';
  configured: boolean;
};
type Item = { id: number; kind: string; label: string; enabled: boolean; google?: GoogleInfo; discord?: DiscordInfo };

// Les trois liaisons « en un clic » affichées d'emblée ; tout le reste est dans « Autres applications ».
const FEATURED = ['google', 'telegram', 'discord'] as const;
const FEATURED_TITLES: Record<string, string> = { google: 'Google' };

/** Connexion active : logo, nom, « Connecté » (ou « En pause », « À reconnecter ») et un menu « ⋯ » pour la gérer. */
function ConnectedRow({ item, canEdit, onAddAnother, onConfigure, onResult }: {
  item: Item; canEdit: boolean; onAddAnother?: () => void; onConfigure?: () => void; onResult: (feedback: { ok: boolean; text: string }) => void;
}) {
  const [pending, start] = useTransition();
  const form = (id: number) => { const data = new FormData(); data.set('id', String(id)); return data; };
  const test = () => start(async () => {
    const result = await testDestinationAction({}, form(item.id));
    onResult(result.success ? { ok: true, text: `${result.success} (${item.label})` } : { ok: false, text: result.error ?? 'Échec du test.' });
  });
  const reconnect = item.google?.reconnectHref;
  const complete = item.google && !item.google.complete ? item.google.addHref : null;
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-3">
    <div className="flex min-w-0 items-center gap-3">
      <BrandIcon kind={item.kind} plain />
      <h3 className="min-w-0 truncate font-medium" title={item.label}>{item.label}</h3>
      {reconnect ? (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-amber-500/10 px-3 text-amber-600 text-sm">À reconnecter</Badge>
      ) : complete ? (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-amber-500/10 px-3 text-amber-600 text-sm">À compléter</Badge>
      ) : item.discord && !item.discord.configured ? (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-amber-500/10 px-3 text-amber-600 text-sm">À configurer</Badge>
      ) : item.enabled ? (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-emerald-600/10 px-3 text-emerald-600 text-sm">{pending ? 'Envoi…' : 'Connecté'}</Badge>
      ) : (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-muted px-3 text-muted-foreground text-sm">En pause</Badge>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label={`Gérer ${item.label}`} className="size-7 rounded-full shadow-none" size="icon" variant="ghost"><MoreHorizontal aria-hidden="true" size={16} /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="pb-2">
          <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
          {reconnect && <DropdownMenuItem asChild className="cursor-pointer py-1 focus:bg-transparent focus:underline"><a href={reconnect}><RefreshCw aria-hidden="true" className="opacity-60" size={16} />Reconnecter</a></DropdownMenuItem>}
          {!reconnect && complete && <DropdownMenuItem asChild className="cursor-pointer py-1 focus:bg-transparent focus:underline"><a href={complete}><Plus aria-hidden="true" className="opacity-60" size={16} />Compléter la connexion</a></DropdownMenuItem>}
          {canEdit && onConfigure && <DropdownMenuItem className="cursor-pointer py-1 focus:bg-transparent focus:underline" onSelect={onConfigure}><Hash aria-hidden="true" className="opacity-60" size={16} />Configurer les salons</DropdownMenuItem>}
          <DropdownMenuItem className="cursor-pointer py-1 focus:bg-transparent focus:underline" onSelect={test} disabled={pending}><Send aria-hidden="true" className="opacity-60" size={16} />Envoyer un test</DropdownMenuItem>
          {canEdit && (
            <DropdownMenuItem className="cursor-pointer py-1 focus:bg-transparent focus:underline" onSelect={() => start(() => toggleDestinationAction(form(item.id)))}>
              {item.enabled ? <><Pause aria-hidden="true" className="opacity-60" size={16} />Mettre en pause</> : <><Play aria-hidden="true" className="opacity-60" size={16} />Réactiver</>}
            </DropdownMenuItem>
          )}
          {canEdit && onAddAnother && (
            <DropdownMenuItem className="cursor-pointer py-1 focus:bg-transparent focus:underline" onSelect={onAddAnother}><Plus aria-hidden="true" className="opacity-60" size={16} />Connecter un autre compte</DropdownMenuItem>
          )}
          {canEdit && (
            <DropdownMenuItem className="cursor-pointer py-1 text-destructive focus:bg-transparent focus:text-destructive focus:underline" onSelect={() => start(() => removeDestinationAction(form(item.id)))}>
              <Trash2 aria-hidden="true" className="opacity-60" size={16} />Supprimer
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {item.google && !reconnect && <GoogleServicesLine google={item.google} />}
    </div>
  );
}

/** Ce qui est relié pour ce compte Google, et ce qui manque, en clair, avec le bouton pour compléter. */
function GoogleServicesLine({ google }: { google: GoogleInfo }) {
  const list = (labels: string[]) => labels.join(', ');
  return (
    <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 ps-9 text-xs">
      <span>{google.services.length ? `Relié : ${list(google.services)}` : 'Aucune application reliée'}</span>
      {google.missing.length > 0 && google.addHref && (
        <a href={google.addHref} className="text-primary font-medium underline underline-offset-4">Ajouter {list(google.missing)} en un clic</a>
      )}
    </div>
  );
}


const GOOGLE_HINTS: Record<GoogleService, string> = {
  gmail: 'Vos e-mails triés automatiquement (Demandes, Couples, Administratif, Publicités) et les demandes ajoutées à Aumatly.',
  calendar: 'Une date bloquée dans votre agenda pour chaque demande.',
  sheets: 'Une ligne de suivi par demande, dans un tableur créé pour vous.',
  docs: 'Un compte rendu par demande, dans un document créé pour vous.',
  drive: 'Vos dossiers et pièces jointes synchronisés avec Google Drive.',
};

function GoogleConnect({ entry, ready, onBack }: { entry: Connection; ready: boolean; onBack: () => void }) {
  const technical = useContext(TechnicalContext);
  const [fullGmailHistory, setFullGmailHistory] = useState(false);
  return (
    <form action="/api/google/start" method="get" className="space-y-5 rounded-lg border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind={entry.kind} />
        <div>
          <h3 className="text-lg font-semibold">Connecter Google</h3>
          <p className="text-muted-foreground text-sm">{entry.tagline} · <span className="font-medium">{entry.cost}</span></p>
        </div>
      </div>
      {/* Plus rien à cocher : une seule autorisation relie toutes les applications, prêtes dès le retour. */}
      <div className="space-y-2">
        <p className="text-sm font-medium">Tout est relié en une fois :</p>
        <ul className="space-y-2" aria-label="Applications reliées">
          {SERVICE_KEYS.map((service) => (
            <li key={service} className="flex items-start gap-3 rounded-lg border px-3 py-2.5">
              <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
              <span><span className="block text-sm font-medium">{GOOGLE_SERVICES[service].label}</span><span className="text-muted-foreground block text-xs">{GOOGLE_HINTS[service]}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5">
        <input
          type="checkbox"
          name="gmailHistory"
          value="all"
          checked={fullGmailHistory}
          onChange={(event) => setFullGmailHistory(event.target.checked)}
          className="accent-primary mt-1 size-4"
        />
        <span>
          <span className="block text-sm font-medium">Analyser toute l’Inbox existante</span>
          <span className="text-muted-foreground block text-xs">Optionnel : historique complet, traité par lots reprenables. Sinon, seuls les 100 messages les plus récents (14 jours) sont analysés.</span>
        </span>
      </label>
      <p className="text-muted-foreground text-xs">Google vous demandera ces accès en une seule fois ; vous pouvez en décocher un sur son écran, Aumatly n’utilise que ce que vous accordez. Dans Gmail, Aumatly pose seulement ses libellés : il n’envoie, ne supprime ni n’archive rien. Vous pouvez tout retirer à tout moment avec « Supprimer ».</p>
      {ready ? (
        <Button type="submit">Connecter mon compte Google</Button>
      ) : !technical ? <NotOpenYet label="Google" /> : (
        <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm">
          Google n’est pas encore configuré sur ce serveur. L’administrateur doit créer le client OAuth Aumatly dans Google Cloud,
          autoriser l’URL <code className="bg-muted rounded px-1">BASE_URL/api/google/callback</code>, puis renseigner
          <code className="bg-muted mx-1 rounded px-1">GOOGLE_CLIENT_ID</code> et
          <code className="bg-muted mx-1 rounded px-1">GOOGLE_CLIENT_SECRET</code> côté serveur.
          <code className="bg-muted mx-1 rounded px-1">npm run connexions</code> guide cette configuration ; redémarrez ensuite le serveur.
          Cela ne relie pas votre compte : vous pourrez le faire ici, avec votre consentement, une fois la configuration prête.
        </p>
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
  const technical = useContext(TechnicalContext);
  if (!technical) {
    return (
      <div className="space-y-3">
        <NotOpenYet label={entry.label} />
        <button type="button" onClick={onManual} className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4">Utiliser la méthode manuelle</button>
      </div>
    );
  }
  if (entry.kind === 'discord') {
    return (
      <div className="space-y-3">
        <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm">
          Cette étape concerne l’exploitant d’Aumatly, une seule fois. Se connecter au Developer Portal ne connecte pas Discord à Aumatly et ne renvoie pas sur ce site : il faut d’abord y créer l’application Aumatly, puis saisir ses identifiants dans l’assistant local. Après cette préparation et le redémarrage du serveur, « Connecter » ouvrira l’autorisation Discord ; vous choisirez ensuite les salons ici.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="bg-muted rounded px-2 py-1.5 text-sm">npm run connexions -- --discord</code>
          <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="text-primary inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4">
            Créer l’application (exploitant) <ExternalLink aria-hidden="true" size={14} />
          </a>
        </div>
        <button type="button" onClick={onManual} className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4">Utiliser un webhook Discord existant</button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm">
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
    <div className="space-y-5 rounded-lg border p-5">
      <ConnectHeader entry={entry} title="Connecter Telegram" onBack={onBack} />
      {!ready ? <NotReady entry={entry} variables={['TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_USERNAME']} onManual={onManual} />
        : link?.error ? <p className="text-destructive text-sm" role="alert">{link.error}</p>
        : status === 'linked' ? (
          <div className="bg-success/10 flex items-start gap-3 rounded-lg px-4 py-3 text-sm" role="status">
            <Check className="text-success mt-0.5 size-4 shrink-0" />
            <span><strong>Telegram est relié</strong> ({label}). Aumatly vient de vous écrire : choisissez dans Telegram les messages que vous voulez recevoir.</span>
          </div>
        ) : (
          <>
            <ol className="text-muted-foreground grid gap-2 text-sm sm:grid-cols-3">
              {['Ouvrez Telegram avec le bouton', 'Appuyez sur « Démarrer »', 'C’est tout : Aumatly vous guide'].map((step, index) => (
                <li key={step} className="bg-muted/50 flex items-center gap-2 rounded-lg px-3 py-2.5"><span className="bg-background text-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>{step}</li>
              ))}
            </ol>
            <div className="grid gap-3 sm:grid-cols-2">
              <a href={link?.privateUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} aria-disabled={!link?.privateUrl || pending}
                className="hover:border-primary bg-background group flex flex-col gap-1 rounded-lg border p-4 transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50">
                <span className="flex items-center gap-2 text-sm font-semibold"><Send className="text-primary size-4" /> Dans une conversation privée <span className="bg-accent text-accent-foreground rounded-full px-2 py-0.5 text-[11px] font-medium">Recommandé</span></span>
                <span className="text-muted-foreground text-xs">Le plus simple : Aumatly vous écrit directement.</span>
                <span className="text-primary mt-2 inline-flex items-center gap-1 text-sm font-medium">Ouvrir Telegram <ExternalLink className="size-3.5" /></span>
              </a>
              <a href={link?.groupUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} aria-disabled={!link?.groupUrl || pending}
                className="hover:border-primary bg-background flex flex-col gap-1 rounded-lg border p-4 transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50">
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

/** Discord : autoriser le serveur, puis cartographier les salons existants. */
function DiscordConnect({ entry, ready, onBack, onManual }: { entry: Connection; ready: boolean; onBack: () => void; onManual: () => void }) {
  return (
    <div className="space-y-5 rounded-lg border p-5">
      <ConnectHeader entry={entry} title="Connecter Discord" onBack={onBack} />
      {!ready ? <NotReady entry={entry} variables={['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN']} onManual={onManual} /> : (
        <>
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm font-medium">Comment fonctionne la connexion</p>
            <p className="text-muted-foreground mt-1 text-xs">Après votre autorisation, choisissez votre serveur sur Aumatly. Aumatly recense ensuite ses salons ; vous choisissez où envoyer chaque information.</p>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {DISCORD_EVENT_OPTIONS.map((event) => (
                <li key={event.key} className="bg-background flex items-center gap-2 rounded-lg px-3 py-2 text-sm"><Hash className="text-muted-foreground size-3.5" />{event.label}</li>
              ))}
            </ul>
          </div>
          <p className="text-muted-foreground text-xs">Discord vous demandera d’autoriser Aumatly à voir les serveurs auxquels vous pouvez ajouter des applications. Vous choisirez le serveur ici, puis validerez l’installation du robot dans Discord. Aumatly n’accède pas à l’historique des messages.</p>
          <Button asChild><a href="/api/discord/start">Continuer vers Discord</a></Button>
        </>
      )}
    </div>
  );
}

function DiscordServerPicker({ item, onBack }: { item: Item & { discord: DiscordInfo }; onBack: () => void }) {
  return (
    <div className="space-y-5 rounded-lg border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour aux connexions</button>
      <div>
        <h3 className="text-lg font-semibold">Choisir un serveur Discord</h3>
        <p className="text-muted-foreground mt-1 text-sm">Sélectionnez le serveur où installer Aumatly. Vous confirmerez l’installation sur Discord, puis choisirez les salons ici.</p>
      </div>
      <div className="space-y-2">
        {item.discord.guildCandidates.map((guild) => (
          <div key={guild.id} className="flex min-w-0 items-center gap-3 rounded-lg border px-3 py-3">
            <BrandIcon kind="discord" plain />
            <p className="min-w-0 flex-1 truncate text-sm font-medium">{guild.name}</p>
            <Button asChild size="sm">
              <a href={`/api/discord/install?destination=${item.id}&guild=${encodeURIComponent(guild.id)}`}>Choisir</a>
            </Button>
          </div>
        ))}
      </div>
      {item.discord.guildCandidates.length === 0 && (
        <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm">Aucun serveur administrable n’a été trouvé sur ce compte Discord. Vérifiez que vous pouvez gérer les intégrations du serveur.</p>
      )}
      <p className="text-muted-foreground text-xs">Seuls les serveurs où votre compte peut installer une application sont affichés. Aumatly ne reçoit ni ne conserve votre mot de passe Discord.</p>
    </div>
  );
}

function DiscordSetup({ item, onBack }: { item: Item & { discord: DiscordInfo }; onBack: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(configureDiscordRoutesAction, {});
  const [routes, setRoutes] = useState<DiscordEventRoutes>(item.discord.routes);
  const [channels, setChannels] = useState(item.discord.channels);
  const [scanning, setScanning] = useState(true);
  const [scanError, setScanError] = useState('');
  const [scanAttempt, setScanAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setScanning(true);
    setScanError('');
    inspectDiscordGuildAction(item.id).then((result) => {
      if (!active) return;
      if (result.error) setScanError(result.error);
      else if (result.channels) {
        setChannels(result.channels);
        const available = new Set(result.channels.map((channel) => channel.id));
        setRoutes((current) => Object.fromEntries(Object.entries(current).filter(([, channelId]) => available.has(channelId))));
      }
      setScanning(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setScanError(error instanceof Error ? error.message : 'Impossible de cartographier ce serveur Discord.');
      setScanning(false);
    });
    return () => { active = false; };
  }, [item.id, scanAttempt]);

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state, router]);

  const groups = [...new Set(channels.map((channel) => channel.parentName ?? 'Sans catégorie'))];
  const channelLabel = (channel: DiscordGuildChannel) => `${channel.parentName ? `${channel.parentName} / ` : ''}#${channel.name}`;

  return (
    <form action={action} className="space-y-5 rounded-lg border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour aux connexions</button>
      <div>
        <h3 className="text-lg font-semibold">Cartographie de {item.discord.guildName}</h3>
        <p className="text-muted-foreground mt-1 text-sm">L’agent analyse le serveur autorisé, puis vous laisse choisir où envoyer chaque type d’information. Plusieurs types peuvent partager un salon.</p>
      </div>
      {scanning ? (
        <p className="bg-muted/50 flex items-center gap-2 rounded-lg px-4 py-3 text-sm" role="status"><Loader2 aria-hidden="true" className="animate-spin" size={16} /> Connexion en cours : l’agent recense les catégories et salons accessibles…</p>
      ) : scanError ? (
        <div className="space-y-3">
          <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm" role="alert">{scanError}</p>
          <Button type="button" variant="outline" onClick={() => setScanAttempt((attempt) => attempt + 1)}>Relancer l’analyse</Button>
        </div>
      ) : channels.length === 0 ? (
        <p className="bg-warning/10 rounded-lg px-4 py-3 text-sm">Aucun salon texte n’a été recensé. Vérifiez que le robot peut voir les salons de ce serveur.</p>
      ) : (
        <>
          <div className="rounded-lg border p-3">
            <h4 className="text-sm font-medium">Salons détectés ({channels.length})</h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {groups.map((group) => (
                <div key={group} className="min-w-0">
                  <p className="text-muted-foreground mb-1 text-xs font-medium">{group}</p>
                  <ul className="space-y-1">
                    {channels.filter((channel) => (channel.parentName ?? 'Sans catégorie') === group).map((channel) => (
                      <li key={channel.id} className="truncate text-sm" title={channelLabel(channel)}># {channel.name}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="routes" value={JSON.stringify(routes)} />
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Routage des informations</legend>
            {DISCORD_EVENT_OPTIONS.map((event) => (
              <label key={event.key} className="grid gap-2 rounded-lg border px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                <span className="text-sm font-medium">{event.label}</span>
                <select
                  aria-label={event.label}
                  value={routes[event.key] ?? ''}
                  onChange={(e) => setRoutes((current) => ({ ...current, [event.key]: e.target.value }))}
                  className="bg-background h-10 min-w-0 rounded-md border px-3 text-sm"
                >
                  <option value="">Ne pas envoyer</option>
                  {groups.map((group) => (
                    <optgroup key={group} label={group}>
                      {channels.filter((channel) => (channel.parentName ?? 'Sans catégorie') === group).map((channel) => (
                        <option key={channel.id} value={channel.id}>{channelLabel(channel)}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          <p className="text-muted-foreground text-xs">À l’enregistrement, l’agent crée ou réutilise un webhook Aumatly dans chaque salon choisi. Il n’accède pas aux messages du serveur ; seuls les salons sélectionnés reçoivent des notifications.</p>
          {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
          {state.success && <p className="text-success text-sm" role="status">{state.success}</p>}
          <Button type="submit" disabled={pending || channels.length === 0}>
            {pending ? <><Loader2 aria-hidden="true" className="animate-spin" size={16} /> Configuration en cours…</> : 'Enregistrer la cartographie'}
          </Button>
        </>
      )}
    </form>
  );
}

function ConnectForm({ entry, onBack }: { entry: Connection; onBack: () => void }) {
  const [state, action] = useActionState(addDestinationAction, {});
  useEffect(() => { if (state.success && !state.error) { const t = setTimeout(onBack, 1800); return () => clearTimeout(t); } }, [state, onBack]);
  return (
    <form action={action} className="space-y-5 rounded-lg border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind={entry.kind} />
        <div>
          <h3 className="text-lg font-semibold">Connecter {entry.label}</h3>
          <p className="text-muted-foreground text-sm">{entry.tagline} · <span className="font-medium">{entry.cost}</span></p>
        </div>
      </div>
      <ol className="bg-muted/50 list-decimal space-y-1.5 rounded-lg py-3 pr-4 pl-8 text-sm">{entry.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      {entry.setupUrl && <a href={entry.setupUrl} target="_blank" rel="noopener noreferrer" className="text-primary inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4">Ouvrir Microsoft Teams Workflows <ExternalLink aria-hidden="true" size={14} /></a>}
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

export function DestinationsPanel({ items, canEdit, connectorReady, showTechnical = false, googleReady, telegramReady, discordReady, initialDiscordDestinationId }: {
  items: Item[]; canEdit: boolean; connectorReady: boolean; showTechnical?: boolean; googleReady: boolean; telegramReady: boolean; discordReady: boolean; initialDiscordDestinationId?: number;
}) {
  const [selected, setSelected] = useState<Connection | null>(null);
  const [discordEditingId, setDiscordEditingId] = useState<number | null>(initialDiscordDestinationId ?? null);
  const [manual, setManual] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = (entry: Connection) => !needle || `${entry.label} ${entry.tagline}`.toLowerCase().includes(needle);
  const close = () => { setPicking(false); setQuery(''); };
  const featured = FEATURED.map((kind) => CATALOG.find((entry) => entry.kind === kind)!).filter(Boolean);
  const flowOpen = canEdit && (selected !== null || picking || discordEditingId !== null);
  const discordEditing = items.find((item) => item.id === discordEditingId && item.kind === 'discord' && item.discord);
  return (
    <TechnicalContext.Provider value={showTechnical}>
    <Integrations
      title="Vos intégrations"
      description="Reliez vos outils en un clic : Aumatly vous prévient au bon endroit à chaque demande, réponse prête ou relance."
      className="max-w-none"
    >
      {!connectorReady && (
        // Le prestataire n'a rien à réparer lui-même : le détail technique n'est montré qu'au fondateur.
        <p className="bg-warning/10 rounded-lg px-3 py-2.5 text-sm">
          {showTechnical
            ? <><strong className="font-medium">Le connecteur est arrêté.</strong> Lancez <code className="bg-muted rounded px-1">npm run demarrer</code> pour que les messages partent (détail dans l’espace fondateur).</>
            : <><strong className="font-medium">Les notifications sont en pause.</strong> Elles repartiront dès que le service d’envoi d’Aumatly sera relancé.</>}
        </p>
      )}
      {canEdit && selected && (() => {
        const back = () => { setSelected(null); setManual(false); close(); };
        if (!manual && selected.oneClick === 'google') return <GoogleConnect key={selected.kind} entry={selected} ready={googleReady} onBack={back} />;
        if (!manual && selected.oneClick === 'telegram') return <TelegramConnect key={selected.kind} entry={selected} ready={telegramReady} onBack={back} onManual={() => setManual(true)} />;
        if (!manual && selected.oneClick === 'discord') return <DiscordConnect key={selected.kind} entry={selected} ready={discordReady} onBack={back} onManual={() => setManual(true)} />;
        return <ConnectForm key={selected.kind} entry={selected} onBack={back} />;
      })()}
      {canEdit && discordEditing?.discord?.stage === 'choose_guild' && (
        <DiscordServerPicker key={discordEditing.id} item={{ ...discordEditing, discord: discordEditing.discord }} onBack={() => setDiscordEditingId(null)} />
      )}
      {canEdit && discordEditing?.discord && discordEditing.discord.stage !== 'choose_guild' && (
        <DiscordSetup key={discordEditing.id} item={{ ...discordEditing, discord: discordEditing.discord }} onBack={() => setDiscordEditingId(null)} />
      )}
      {!flowOpen && (
        <>
          {featured.map((entry) => {
            const own = items.filter((item) => item.kind === entry.kind);
            if (own.length === 0) {
              return (
                <IntegrationRow key={entry.kind} icon={<BrandIcon kind={entry.kind} plain />} title={FEATURED_TITLES[entry.kind] ?? entry.label}
                  href={canEdit && entry.kind === 'discord' && discordReady ? '/api/discord/start' : undefined}
                  onConnect={() => setSelected(entry)} disabled={!canEdit} />
              );
            }
            return own.map((item) => (
              <ConnectedRow key={item.id} item={item} canEdit={canEdit} onAddAnother={() => setSelected(entry)}
                onConfigure={item.discord ? () => setDiscordEditingId(item.id) : undefined} onResult={setFeedback} />
            ));
          })}
          {items.filter((item) => !(FEATURED as readonly string[]).includes(item.kind)).map((item) => (
            <ConnectedRow key={item.id} item={item} canEdit={canEdit} onResult={setFeedback} />
          ))}
          <IntegrationRow
            icon={(
              <span className="flex -space-x-1.5">
                {['whatsapp', 'slack', 'ntfy'].map((kind) => <BrandIcon key={kind} kind={kind} plain className="size-6 rounded-full bg-card ring-2 ring-card [&_svg]:size-5" />)}
              </span>
            )}
            title="Autres applications"
            connectLabel="Parcourir"
            onConnect={() => setPicking(true)}
            disabled={!canEdit}
          />
          {feedback && <p role="status" className={feedback.ok ? 'text-emerald-600 text-sm' : 'text-destructive text-sm'}>{feedback.text}</p>}
        </>
      )}
      {canEdit && !selected && picking && (
        <div className="rounded-lg border">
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
                      <button key={entry.kind} type="button" onClick={() => setSelected(entry)} className="hover:bg-muted flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors">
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
    </Integrations>
    </TechnicalContext.Provider>
  );
}
