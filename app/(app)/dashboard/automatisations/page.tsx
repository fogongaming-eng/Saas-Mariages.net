import type { Metadata } from 'next';
import Link from 'next/link';
import { asc, count, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, mailItems, mailboxSyncs } from '@/lib/db/schema';
import { MailboxStatus } from './mailbox-status';
import { CallsPanel } from './calls-panel';
import { listDevices } from '@/lib/calls/service';
import { baseUrl } from '@/lib/http/site';
import { LeadSendersForm } from './lead-senders-form';
import { googleServicesOf, googleView, isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { telegramConfigured } from '@/lib/messaging/telegram';
import { discordConfigured, discordGuildCandidatesOf, discordInventoryOf, discordRoutesOf, isDiscordBot } from '@/lib/messaging/discord';
import { connectorConfigured, connectorOnline } from '@/lib/connector/notify';
import { PageHeader } from '@/components/app/page-header';
import { Integrations } from '@/components/ui/integrations';
import { emailConfigured } from '@/lib/email';
import { aiAutoSendAllowed, ensureInboundToken, inboundAddress } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { aiConfigured } from '@/lib/ai/draft';
import { ollamaAvailable } from '@/lib/ai/ollama';
import { localAiProvider } from '@/lib/ai/provider';
import { vllmAvailable } from '@/lib/ai/vllm';
import { CopyField } from './copy-field';
import { AutomationSettings } from './settings-form';
import { DestinationsPanel } from './destinations-panel';

export const metadata: Metadata = { title: 'Connexions' };
export const dynamic = 'force-dynamic';

// Messages de retour après la liaison Google (paramètre « google » de l'adresse).
const GOOGLE_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  ok: { tone: 'ok', text: 'Google est connecté. Cliquez sur « Tester » : une demande d’exemple arrive dans les services reliés.' },
  tri: { tone: 'ok', text: 'Google est connecté : Aumatly trie maintenant vos e-mails (libellés « Aumatly/… » dans Gmail). Les nouvelles demandes arrivent dans Demandes, avec une réponse préparée.' },
  identite: { tone: 'ok', text: 'Votre compte Google est reconnu. Gmail n’a pas été autorisé : aucune boîte n’a été lue.' },
  gmail_non_autorise: { tone: 'warn', text: 'Votre compte Aumatly est ouvert, mais Gmail n’a pas été autorisé. Aucune boîte n’a été lue ; vous pourrez autoriser Gmail plus tard.' },
  gmail_reserve_proprietaire: { tone: 'warn', text: 'Votre compte est ouvert, mais seul le propriétaire de l’espace peut connecter Gmail.' },
  gmail_jeton_manquant: { tone: 'warn', text: 'Votre compte est ouvert, mais Google n’a pas fourni l’autorisation durable pour Gmail. Relancez la connexion et acceptez les autorisations demandées.' },
  email_conflict: { tone: 'warn', text: 'Cette adresse Google est déjà liée à un autre compte Aumatly. Utilisez ce compte ou contactez le support.' },
  compte_different: { tone: 'warn', text: 'Le compte Google choisi pour Gmail ne correspond pas à celui utilisé pour ouvrir Aumatly. Aucun e-mail n’a été lu.' },
  partiel: { tone: 'warn', text: 'Google est connecté, mais le tableur ou le document n’a pas pu être créé. Relancez la connexion Google pour réessayer.' },
  annule: { tone: 'warn', text: 'Connexion annulée : rien n’a été relié à votre compte Google.' },
  erreur: { tone: 'warn', text: 'La connexion à Google n’a pas abouti. Réessayez ; si cela continue, contactez le support.' },
  aucun_service: { tone: 'warn', text: 'Google n’a accordé aucun des services demandés. Relancez la connexion et acceptez les cases proposées.' },
  non_configure: { tone: 'warn', text: 'La liaison Google n’est pas encore activée sur ce serveur.' },
  refuse: { tone: 'warn', text: 'Seul un propriétaire de l’espace peut relier un compte Google.' },
  limite: { tone: 'warn', text: 'Huit connexions au maximum : supprimez-en une avant d’en ajouter.' },
};

// Messages de retour après la liaison Discord (paramètre « discord »).
const DISCORD_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  serveurs: { tone: 'ok', text: 'Discord est lié à Aumatly. Choisissez sur cette page le serveur où installer l’application.' },
  analyser: { tone: 'ok', text: 'Le serveur Discord est autorisé. L’agent analyse maintenant ses catégories et salons avant de vous présenter la cartographie.' },
  annule: { tone: 'warn', text: 'Connexion annulée : Aumatly n’a pas été ajouté à votre serveur.' },
  erreur: { tone: 'warn', text: 'La connexion à Discord n’a pas abouti. Vérifiez que vous êtes administrateur du serveur, puis réessayez.' },
  non_configure: { tone: 'warn', text: 'Discord ne peut pas encore démarrer : l’application Aumatly doit d’abord être créée et configurée par son exploitant. Se connecter au Developer Portal ne connecte pas Discord à Aumatly.' },
  refuse: { tone: 'warn', text: 'Seul un propriétaire de l’espace peut relier Discord.' },
  limite: { tone: 'warn', text: 'Huit connexions au maximum : supprimez-en une avant d’en ajouter.' },
  aucun_serveur: { tone: 'warn', text: 'Aucun serveur où vous pouvez gérer les intégrations n’a été trouvé sur ce compte Discord.' },
};

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ google?: string; discord?: string; destination?: string }> }) {
  const { team, role, plan } = await requireTeam();
  const { google, discord, destination } = await searchParams;
  const notice = google ? GOOGLE_NOTICES[google] : discord ? DISCORD_NOTICES[discord] : undefined;
  const token = await ensureInboundToken(team);
  const address = inboundAddress(token);
  const rows = await db.select().from(destinations).where(eq(destinations.teamId, team.id)).orderBy(asc(destinations.createdAt));
  // Seule une vue sans secret part vers l'interface : jamais le jeton, même chiffré.
  const targets = rows.map((row) => {
    const base = { id: row.id, kind: row.kind, label: row.label, enabled: row.enabled };
    if (isDiscordBot(row.kind, row.config)) {
      return {
        ...base,
        discord: {
          guildName: row.config.guildName ?? 'Serveur Discord',
          guildCandidates: discordGuildCandidatesOf(row.config),
          channels: discordInventoryOf(row.config),
          routes: discordRoutesOf(row.config),
          stage: row.config.setupStatus === 'choose_guild' ? 'choose_guild' as const : 'channels' as const,
          configured: row.config.setupStatus === 'ready',
        },
      };
    }
    if (!isOAuthGoogle(row.kind, row.config)) return base;
    const view = googleView(row.config);
    const query = googleServicesOf(row.config).map((service) => `services=${service}`).join('&');
    return { ...base, google: { email: view.email, services: view.services, reconnectHref: view.reconnect ? `/api/google/start?${query}` : null } };
  });
  const aiProvider = localAiProvider();

  const [aiOk, online, autoSendAllowed, syncs, sorted, devices] = await Promise.all([
    aiProvider?.name === 'vllm' ? vllmAvailable() : ollamaAvailable(), connectorOnline(), aiAutoSendAllowed(),
    db.select().from(mailboxSyncs).where(eq(mailboxSyncs.teamId, team.id)),
    db.select({ category: mailItems.category, value: count() }).from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.category),
    listDevices(db, team.id),
  ]);
  const server = baseUrl();

  return (
    <>
      <PageHeader title="Connexions" description="Branchez vos outils : Aumatly vous prévient, remplit votre agenda et vos tableurs, et prépare les réponses." />
      {notice && <p role="status" className={`mb-6 rounded-lg px-4 py-3 text-sm ${notice.tone === 'ok' ? 'bg-accent text-accent-foreground' : 'bg-warning/10'}`}>{notice.text}</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          { ok: aiOk, label: 'IA de rédaction', on: `Prête (${aiProvider?.name ?? 'locale'})`, off: aiConfigured() ? `${aiProvider?.name === 'vllm' ? 'vLLM' : 'Ollama'} éteint — brouillons de secours` : 'Non configurée' },
          { ok: online, label: 'Connecteur', on: 'Actif', off: connectorConfigured() ? 'Arrêté : lancez npm run demarrer' : 'CONNECTOR_SECRET manquant dans .env' },
          { ok: targets.some((t) => t.enabled), label: 'Destinations', on: `${targets.filter((t) => t.enabled).length} active(s)`, off: 'Aucune connexion' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-3 rounded-lg border px-4 py-3">
            <span className={`size-2.5 shrink-0 rounded-full ${item.ok ? 'bg-success' : 'bg-warning'}`} />
            <div><p className="text-sm font-medium">{item.label}</p><p className="text-muted-foreground text-xs">{item.ok ? item.on : item.off}</p></div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <div id="connexions" className="min-w-0 scroll-mt-6">
          <DestinationsPanel items={targets} canEdit={role === 'owner'} connectorReady={online} googleReady={googleCredentials() !== null} telegramReady={telegramConfigured()} discordReady={discordConfigured()}
            initialDiscordDestinationId={['serveurs', 'analyser'].includes(discord ?? '') && /^\d+$/.test(destination ?? '') ? Number(destination) : undefined} />
        </div>
        {syncs.length > 0 && (
          <MailboxStatus syncs={syncs.map((s) => ({
            email: s.email,
            status: s.status,
            lastSyncAt: s.lastSyncAt?.toISOString() ?? null,
            lastError: s.lastError,
            initialScanMode: s.initialScanMode,
            initialScanPhase: s.initialScanPhase,
          }))}
            counts={Object.fromEntries(sorted.map((row) => [row.category, Number(row.value)]))} />
        )}
        <LeadSendersForm senders={team.leadSenders ?? []} canEdit={role === 'owner'} />
        <Integrations id="appels" className="max-w-none scroll-mt-6" title="Appels entrants (Android)"
          description="Quand un couple vous appelle, son nom s’affiche en gris sous le numéro, avec « Voir plus » pour toute la conversation, et l’appel apparaît aussi ici sur l’ordinateur.">
          <div className="rounded-lg border bg-card p-3 sm:p-4">
            <CallsPanel devices={devices.map((device) => ({ id: device.id, label: device.label, lastUsedAt: device.lastUsedAt?.toISOString() ?? null }))} reachable={server.startsWith('https://')} server={server} />
          </div>
        </Integrations>
        <Integrations id="reception" className="max-w-none scroll-mt-6" title="Réception automatique des demandes"
          description="Ajoutez cette adresse dans votre compte Mariages.net : chaque demande reçue y est aussi envoyée, et Aumatly crée la fiche.">
          <div className="space-y-5 rounded-lg border bg-card p-3 sm:p-4">
            {address ? <CopyField value={address} /> : (
              <p className="rounded-md bg-muted px-4 py-3 text-sm">L’adresse de réception sera disponible dès que le service de réception des e-mails sera configuré sur le serveur (INBOUND_EMAIL_ADDRESS). En attendant, utilisez <Link href="/dashboard/demandes/nouvelle" className="underline">Coller un e-mail</Link>.</p>
            )}
            <ol className="text-muted-foreground list-decimal space-y-2 pl-5 text-sm">
              <li>Connectez-vous à votre espace professionnel <strong className="text-foreground">Mariages.net</strong>.</li>
              <li>Ouvrez les réglages de votre compte, rubrique des <strong className="text-foreground">adresses e-mail de réception des demandes</strong>.</li>
              <li>Ajoutez l’adresse ci-dessus et enregistrez. Vos demandes suivantes arriveront dans Aumatly.</li>
            </ol>
            <p className="text-muted-foreground text-xs">Aumatly ne connaît jamais votre mot de passe Mariages.net. Le robot Chromium n’est utilisable que si Aumatly tourne sur votre ordinateur ; l’envoi robot est désactivé sur un serveur SaaS hébergé. Dans ce cas, envoyez depuis votre propre session Mariages.net. Connecter Gmail est une autre option, avec votre consentement.</p>
          </div>
        </Integrations>
        <Integrations className="max-w-none" title="Réponses et relances" description="Ce qu’Aumatly fait seul, et ce qui attend votre validation.">
          <div className="rounded-lg border bg-card p-3 sm:p-4">
            <AutomationSettings autoDraft={team.autoDraft} autoReply={team.autoReply} autoFollowUp={team.autoFollowUp} days={team.followUpDays} followUpAllowed={plan.autoFollowUp} canEdit={role === 'owner'} emailReady={emailConfigured()} autoSendAllowed={autoSendAllowed} />
          </div>
        </Integrations>
      </div>
    </>
  );
}
