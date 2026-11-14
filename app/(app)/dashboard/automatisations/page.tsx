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
import { googleView, isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { telegramConfigured } from '@/lib/messaging/telegram';
import { discordConfigured, discordGuildCandidatesOf, discordInventoryOf, discordRoutesOf, isDiscordBot } from '@/lib/messaging/discord';
import { connectorOnline } from '@/lib/connector/notify';
import { PageHeader } from '@/components/app/page-header';
import { Integrations } from '@/components/ui/integrations';
import { emailConfigured } from '@/lib/email';
import { aiAutoSendAllowed, ensureInboundToken, inboundAddress } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { isAdminEmail } from '@/lib/admin/service';
import { CopyField } from './copy-field';
import { AutomationSettings } from './settings-form';
import { DestinationsPanel } from './destinations-panel';

export const metadata: Metadata = { title: 'Connexions et intégrations' };
export const dynamic = 'force-dynamic';

// Messages de retour après la liaison Google (paramètre « google » de l'adresse).
const GOOGLE_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  ok: { tone: 'ok', text: 'Google est connecté : vos applications sont prêtes. Gmail n’a pas été accordé sur l’écran de Google, aucune boîte n’est donc lue ; « Ajouter Gmail en un clic » l’active quand vous voulez.' },
  tri: { tone: 'ok', text: 'Google est connecté et vos applications sont prêtes. Aumatly trie maintenant vos e-mails (libellés « Aumatly/… » dans Gmail) ; les nouvelles demandes arrivent dans Demandes, avec une réponse préparée.' },
  identite: { tone: 'ok', text: 'Votre compte Google est reconnu. Gmail n’a pas été autorisé : aucune boîte n’a été lue.' },
  gmail_non_autorise: { tone: 'warn', text: 'Votre compte Aumatly est ouvert, mais Gmail n’a pas été autorisé. Aucune boîte n’a été lue ; vous pourrez autoriser Gmail plus tard.' },
  gmail_reserve_proprietaire: { tone: 'warn', text: 'Votre compte est ouvert, mais seul le propriétaire de l’espace peut connecter Gmail.' },
  gmail_jeton_manquant: { tone: 'warn', text: 'Votre compte est ouvert, mais Google n’a pas fourni l’autorisation durable pour Gmail. Relancez la connexion et acceptez les autorisations demandées.' },
  email_conflict: { tone: 'warn', text: 'Cette adresse Google est déjà liée à un autre compte Aumatly. Utilisez ce compte ou contactez le support.' },
  compte_different: { tone: 'warn', text: 'Le compte Google choisi pour Gmail ne correspond pas à celui utilisé pour ouvrir Aumatly. Aucun e-mail n’a été lu.' },
  partiel: { tone: 'warn', text: 'Google est connecté, mais le tableur ou le document Aumatly n’a pas pu être créé tout de suite. Aumatly réessaie de lui-même à l’ouverture de Tableur ou de Documents.' },
  annule: { tone: 'warn', text: 'Connexion annulée : rien n’a été relié à votre compte Google.' },
  erreur: { tone: 'warn', text: 'La connexion à Google n’a pas abouti. Réessayez ; si cela continue, contactez le support.' },
  aucun_service: { tone: 'warn', text: 'Google n’a accordé aucune application. Relancez la connexion et laissez les cases cochées sur l’écran de Google.' },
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
  const { user, team, role, plan } = await requireTeam();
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
    // Reconnecter, compléter ou ajouter une application : toujours la même autorisation, qui relie tout.
    return {
      ...base,
      google: {
        email: view.email, services: view.services, missing: view.missing, complete: view.complete,
        reconnectHref: view.reconnect ? '/api/google/start' : null,
        addHref: view.missing.length ? '/api/google/start' : null,
      },
    };
  });
  const [online, autoSendAllowed, syncs, sorted, devices] = await Promise.all([
    connectorOnline(), aiAutoSendAllowed(),
    db.select().from(mailboxSyncs).where(eq(mailboxSyncs.teamId, team.id)),
    db.select({ category: mailItems.category, value: count() }).from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.category),
    listDevices(db, team.id),
  ]);
  const server = baseUrl();

  return (
    <>
      <PageHeader title="Connexions et intégrations" description="Branchez vos outils : Aumatly vous prévient et remplit agenda et tableurs." />
      {notice && <p role="status" className={`mb-6 rounded-lg px-4 py-3 text-sm ${notice.tone === 'ok' ? 'bg-accent text-accent-foreground' : 'bg-warning/10'}`}>{notice.text}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
        <div id="connexions" className="min-w-0 scroll-mt-6">
          <DestinationsPanel items={targets} canEdit={role === 'owner'} connectorReady={online} showTechnical={isAdminEmail(user.email)} googleReady={googleCredentials() !== null} telegramReady={telegramConfigured()} discordReady={discordConfigured()}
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
        <Integrations id="expediteurs" className="scroll-mt-6" title="Autres expéditeurs de demandes"
          description="Mariages.net est reconnu tout seul ; ajoutez vos autres sources de demandes.">
          <LeadSendersForm senders={team.leadSenders ?? []} canEdit={role === 'owner'} />
        </Integrations>
        <Integrations id="appels" className="scroll-mt-6" title="Appels entrants (Android)"
          description="Quand un client appelle, son nom s’affiche sur le téléphone et ici.">
          <div className="rounded-lg border bg-card p-3 sm:p-4">
            <CallsPanel devices={devices.map((device) => ({ id: device.id, label: device.label, lastUsedAt: device.lastUsedAt?.toISOString() ?? null }))} reachable={server.startsWith('https://')} server={server} />
          </div>
        </Integrations>
        <Integrations id="reception" className="scroll-mt-6" title="Réception automatique des demandes"
          description="Ajoutez cette adresse dans Mariages.net pour recevoir chaque demande ici.">
          <div className="space-y-5 rounded-lg border bg-card p-3 sm:p-4">
            {address ? <CopyField value={address} /> : (
              <p className="rounded-md bg-muted px-4 py-3 text-sm">L’adresse de réception n’est pas encore disponible{isAdminEmail(user.email) ? ' (INBOUND_EMAIL_ADDRESS à renseigner sur le serveur)' : ''}. En attendant, utilisez <Link href="/dashboard/demandes/nouvelle" className="underline">Coller un e-mail</Link>.</p>
            )}
            <ol className="text-muted-foreground list-decimal space-y-2 pl-5 text-sm">
              <li>Connectez-vous à votre espace professionnel <strong className="text-foreground">Mariages.net</strong>.</li>
              <li>Ouvrez les réglages de votre compte, rubrique des <strong className="text-foreground">adresses e-mail de réception des demandes</strong>.</li>
              <li>Ajoutez l’adresse ci-dessus et enregistrez. Vos demandes suivantes arriveront dans Aumatly.</li>
            </ol>
            <p className="text-muted-foreground text-xs">Aumatly ne connaît jamais votre mot de passe Mariages.net : vous répondez depuis votre propre session Mariages.net, ou Aumatly le fait pour vous, après votre validation, quand il tourne sur votre ordinateur. Relier Gmail est une autre option, avec votre accord.</p>
          </div>
        </Integrations>
        <Integrations title="Réponses et relances" description="Ce qu’Aumatly fait seul, et ce qui attend votre validation.">
          <div className="rounded-lg border bg-card p-3 sm:p-4">
            <AutomationSettings autoDraft={team.autoDraft} autoReply={team.autoReply} autoFollowUp={team.autoFollowUp} days={team.followUpDays} followUpAllowed={plan.autoFollowUp} canEdit={role === 'owner'} emailReady={emailConfigured()} autoSendAllowed={autoSendAllowed} />
          </div>
        </Integrations>
      </div>
    </>
  );
}
