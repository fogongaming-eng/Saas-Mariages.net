import type { Metadata } from 'next';
import Link from 'next/link';
import { Inbox, Repeat, Send } from 'lucide-react';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { googleServicesOf, googleView, isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { telegramConfigured } from '@/lib/messaging/telegram';
import { discordConfigured } from '@/lib/messaging/discord';
import { connectorConfigured, connectorOnline } from '@/lib/connector/notify';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { emailConfigured } from '@/lib/email';
import { aiAutoSendAllowed, ensureInboundToken, inboundAddress } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { aiConfigured } from '@/lib/ai/draft';
import { ollamaAvailable } from '@/lib/ai/ollama';
import { CopyField } from './copy-field';
import { AutomationSettings } from './settings-form';
import { DestinationsPanel } from './destinations-panel';

export const metadata: Metadata = { title: 'Connexions' };
export const dynamic = 'force-dynamic';

// Messages de retour après la liaison Google (paramètre « google » de l'adresse).
const GOOGLE_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  ok: { tone: 'ok', text: 'Google est connecté. Cliquez sur « Tester » : une demande d’exemple arrive dans les services reliés.' },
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
  ok: { tone: 'ok', text: 'Discord est connecté : Aumatly a créé sa catégorie et ses salons sur votre serveur. Cliquez sur « Tester » pour voir arriver une demande d’exemple dans #demandes.' },
  annule: { tone: 'warn', text: 'Connexion annulée : Aumatly n’a pas été ajouté à votre serveur.' },
  erreur: { tone: 'warn', text: 'La connexion à Discord n’a pas abouti. Vérifiez que vous êtes administrateur du serveur, puis réessayez.' },
  non_configure: { tone: 'warn', text: 'La liaison Discord n’est pas encore activée sur ce serveur.' },
  refuse: { tone: 'warn', text: 'Seul un propriétaire de l’espace peut relier Discord.' },
  limite: { tone: 'warn', text: 'Huit connexions au maximum : supprimez-en une avant d’en ajouter.' },
};

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ google?: string; discord?: string }> }) {
  const { team, role, plan } = await requireTeam();
  const { google, discord } = await searchParams;
  const notice = google ? GOOGLE_NOTICES[google] : discord ? DISCORD_NOTICES[discord] : undefined;
  const token = await ensureInboundToken(team);
  const address = inboundAddress(token);
  const rows = await db.select().from(destinations).where(eq(destinations.teamId, team.id)).orderBy(asc(destinations.createdAt));
  // Seule une vue sans secret part vers l'interface : jamais le jeton, même chiffré.
  const targets = rows.map((row) => {
    const base = { id: row.id, kind: row.kind, label: row.label, enabled: row.enabled };
    if (!isOAuthGoogle(row.kind, row.config)) return base;
    const view = googleView(row.config);
    const query = googleServicesOf(row.config).map((service) => `services=${service}`).join('&');
    return { ...base, google: { email: view.email, services: view.services, reconnectHref: view.reconnect ? `/api/google/start?${query}` : null } };
  });

  const [aiOk, online, autoSendAllowed] = await Promise.all([ollamaAvailable(), connectorOnline(), aiAutoSendAllowed()]);

  return (
    <>
      <PageHeader title="Connexions" description="Branchez vos outils : Aumatly vous prévient, remplit votre agenda et vos tableurs, et prépare les réponses." />
      {notice && <p role="status" className={`mb-6 rounded-xl px-4 py-3 text-sm ${notice.tone === 'ok' ? 'bg-accent text-accent-foreground' : 'bg-warning/10'}`}>{notice.text}</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          { ok: aiOk, label: 'IA de rédaction', on: 'Prête (Ollama)', off: aiConfigured() ? 'Ollama éteint — brouillons de secours' : 'Non configurée' },
          { ok: online, label: 'Connecteur', on: 'Actif', off: connectorConfigured() ? 'Arrêté : lancez npm run demarrer' : 'CONNECTOR_SECRET manquant dans .env' },
          { ok: targets.some((t) => t.enabled), label: 'Destinations', on: `${targets.filter((t) => t.enabled).length} active(s)`, off: 'Aucune connexion' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-3 rounded-xl border px-4 py-3">
            <span className={`size-2.5 shrink-0 rounded-full ${item.ok ? 'bg-success' : 'bg-warning'}`} />
            <div><p className="text-sm font-medium">{item.label}</p><p className="text-muted-foreground text-xs">{item.ok ? item.on : item.off}</p></div>
          </div>
        ))}
      </div>
      <div className="grid gap-6">
        <Card id="reception" className="scroll-mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Inbox className="text-primary size-4" /> Réception automatique des demandes</CardTitle>
            <CardDescription>Ajoutez cette adresse dans votre compte Mariages.net : chaque demande reçue y est aussi envoyée, et Aumatly crée la fiche.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {address ? <CopyField value={address} /> : (
              <p className="bg-accent text-accent-foreground rounded-xl px-4 py-3 text-sm">L’adresse de réception sera disponible dès que le service de réception des e-mails sera configuré sur le serveur (INBOUND_EMAIL_ADDRESS). En attendant, utilisez <Link href="/dashboard/demandes/nouvelle" className="underline">Coller un e-mail</Link>.</p>
            )}
            <ol className="text-muted-foreground list-decimal space-y-2 pl-5 text-sm">
              <li>Connectez-vous à votre espace professionnel <strong className="text-foreground">Mariages.net</strong>.</li>
              <li>Ouvrez les réglages de votre compte, rubrique des <strong className="text-foreground">adresses e-mail de réception des demandes</strong>.</li>
              <li>Ajoutez l’adresse ci-dessus et enregistrez. Vos demandes suivantes arriveront dans Aumatly.</li>
            </ol>
            <p className="text-muted-foreground text-xs">Aumatly ne se connecte pas à votre compte et n’agit jamais sur le site Mariages.net : il lit uniquement les e-mails reçus à cette adresse.</p>
          </CardContent>
        </Card>
        <Card id="connexions" className="scroll-mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Send className="text-primary size-4" /> Connexions</CardTitle>
            <CardDescription>À chaque nouvelle demande, réponse prête ou relance, un récapitulatif part automatiquement vers ces destinations. Depuis la notification, vous générez une réponse IA, vous répondez, ou vous fermez pour plus tard.</CardDescription>
          </CardHeader>
          <CardContent>
            <DestinationsPanel items={targets} canEdit={role === 'owner'} connectorReady={online} googleReady={googleCredentials() !== null} telegramReady={telegramConfigured()} discordReady={discordConfigured()} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Repeat className="text-primary size-4" /> Réponses et relances</CardTitle>
          </CardHeader>
          <CardContent>
            <AutomationSettings autoDraft={team.autoDraft} autoReply={team.autoReply} autoFollowUp={team.autoFollowUp} days={team.followUpDays} followUpAllowed={plan.autoFollowUp} canEdit={role === 'owner'} emailReady={emailConfigured()} autoSendAllowed={autoSendAllowed} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
