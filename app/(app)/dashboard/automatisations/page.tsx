import type { Metadata } from 'next';
import Link from 'next/link';
import { Bell, ChevronDown, PhoneIncoming, Repeat } from 'lucide-react';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, deviceTokens } from '@/lib/db/schema';
import { googleServicesOf, googleView, isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GoogleLogo } from '@/components/google-logo';
import { PageHeader } from '@/components/app/page-header';
import { ensureInboundToken, inboundAddress, canSendEmail } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { CopyField } from './copy-field';
import { AutomationSettings } from './settings-form';
import { DestinationsPanel } from './destinations-panel';
import { CallsPanel } from './calls-panel';
import { GoogleCard, type GoogleAccount } from './google-card';
import { discordAppReady, telegramBotReady } from '@/lib/connector/bots';

export const metadata: Metadata = { title: 'Connexions' };
export const dynamic = 'force-dynamic';

// Messages de retour après la liaison Google (paramètre « google » de l'adresse).
const GOOGLE_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  ok: { tone: 'ok', text: 'Votre compte Google est relié. Vos demandes Mariages.net des 14 derniers jours arrivent en ce moment, puis automatiquement toutes les quelques minutes. Chaque nouvelle demande rejoint votre agenda et votre tableur, et vos réponses partent de votre Gmail.' },
  partiel: { tone: 'warn', text: 'Google est relié, mais le tableur ou le journal n’a pas pu être créé. Reliez le compte à nouveau pour réessayer.' },
  annule: { tone: 'warn', text: 'Liaison annulée : rien n’a été relié à votre compte Google.' },
  erreur: { tone: 'warn', text: 'La liaison avec Google n’a pas abouti. Réessayez ; si cela continue, écrivez au support.' },
  aucun_service: { tone: 'warn', text: 'Google n’a accordé aucune autorisation. Recommencez et laissez les cases cochées sur la page de Google.' },
  non_configure: { tone: 'warn', text: 'La liaison Google n’est pas encore activée sur ce serveur.' },
  refuse: { tone: 'warn', text: 'Seul un propriétaire de l’espace peut relier un compte Google.' },
  limite: { tone: 'warn', text: 'Huit connexions au maximum : supprimez-en une avant d’en ajouter.' },
};

const DISCORD_NOTICES: Record<string, { tone: 'ok' | 'warn'; text: string }> = {
  ok: { tone: 'ok', text: 'Discord est relié : la catégorie « Aumatly » et ses salons (demandes, relances, devis, rapports) sont prêts.' },
  annule: { tone: 'warn', text: 'Liaison Discord annulée.' },
  erreur: { tone: 'warn', text: 'La liaison Discord n’a pas abouti. Réessayez.' },
  permissions: { tone: 'warn', text: 'Aumatly n’a pas pu créer ses salons : vérifiez que vous avez accepté toutes les autorisations demandées par Discord, puis réessayez.' },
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

  // Comptes Google : une vue sans secret (jamais le jeton, même chiffré).
  const accounts: GoogleAccount[] = rows.filter((row) => isOAuthGoogle(row.kind, row.config)).map((row) => {
    const services = googleServicesOf(row.config);
    const view = googleView(row.config);
    return {
      id: row.id,
      email: view.email,
      services,
      reconnectHref: view.reconnect ? `/api/google/start?${services.map((service) => `services=${service}`).join('&')}` : null,
      checkedAt: row.config.gmailCheckedAt ?? null,
      sheetUrl: row.config.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(row.config.spreadsheetId)}` : null,
      docUrl: row.config.documentId ? `https://docs.google.com/document/d/${encodeURIComponent(row.config.documentId)}` : null,
    };
  });
  const gmailReception = accounts.some((account) => !account.reconnectHref && account.services.includes('gmail'));
  const others = rows.filter((row) => !isOAuthGoogle(row.kind, row.config)).map((row) => ({ id: row.id, kind: row.kind, label: row.label, enabled: row.enabled }));
  const devices = (await db.select().from(deviceTokens).where(eq(deviceTokens.teamId, team.id)).orderBy(asc(deviceTokens.createdAt)))
    .map((device) => ({ id: device.id, label: device.label, lastUsedAt: device.lastUsedAt?.toISOString() ?? null }));
  const emailReady = await canSendEmail(team.id);

  return (
    <>
      <PageHeader title="Connexions" description="Reliez votre compte Google une fois : vos demandes arrivent seules, l’agenda et le tableur se remplissent, vos réponses partent de votre adresse." />
      {notice && <p role="status" className={`mb-6 rounded-xl px-4 py-3 text-sm ${notice.tone === 'ok' ? 'bg-accent text-accent-foreground' : 'bg-warning/10'}`}>{notice.text}</p>}
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><GoogleLogo className="size-4" /> Compte Google</CardTitle>
            <CardDescription>{accounts.length ? 'Tout ce qui est coché fonctionne automatiquement, sans logiciel à laisser ouvert.' : 'Un seul bouton : Aumatly s’occupe ensuite de tout.'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <GoogleCard accounts={accounts} ready={googleCredentials() !== null} canEdit={role === 'owner'} verified={process.env.GOOGLE_APP_VERIFIED === 'true'} />
            {!gmailReception && (
              <details className="group rounded-xl border px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
                  Vous ne recevez pas vos demandes Mariages.net sur Gmail ?
                  <ChevronDown className="text-muted-foreground size-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-3 space-y-3 text-sm">
                  <p className="text-muted-foreground">Ajoutez cette adresse aux adresses de réception de votre compte Mariages.net : chaque demande y est aussi envoyée et Aumatly crée la fiche.</p>
                  {address ? <CopyField value={address} /> : <p className="bg-accent text-accent-foreground rounded-xl px-4 py-3">L’adresse de réception n’est pas encore activée sur ce serveur. En attendant : <Link href="/dashboard/demandes/nouvelle" className="underline">coller un e-mail</Link>.</p>}
                </div>
              </details>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><PhoneIncoming className="text-primary size-4" /> Appels entrants</CardTitle>
            <CardDescription>Quand un couple vous appelle, son prénom s’affiche en gris sous le numéro, avec « Voir plus » pour toute la conversation, avant même de décrocher.</CardDescription>
          </CardHeader>
          <CardContent><CallsPanel devices={devices} /></CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Bell className="text-primary size-4" /> Être prévenu</CardTitle>
            <CardDescription>Un récapitulatif à chaque nouvelle demande, nouveau message ou relance à faire, là où vous êtes déjà (Telegram, Discord, WhatsApp…).</CardDescription>
          </CardHeader>
          <CardContent>
            <DestinationsPanel items={others} canEdit={role === 'owner'} oneClick={{ telegram: telegramBotReady(), discord: discordAppReady() }} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Repeat className="text-primary size-4" /> Réponses et relances</CardTitle>
          </CardHeader>
          <CardContent>
            <AutomationSettings autoDraft={team.autoDraft} autoReply={team.autoReply} autoFollowUp={team.autoFollowUp} days={team.followUpDays} followUpAllowed={plan.autoFollowUp} canEdit={role === 'owner'} emailReady={emailReady} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
