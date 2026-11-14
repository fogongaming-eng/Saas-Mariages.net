import type { Metadata } from 'next';
import { desc, eq } from 'drizzle-orm';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { automationActionLabel } from '@/lib/automations/journal';
import { db } from '@/lib/db/drizzle';
import { activityLogs, ActivityType, leads, mailItems, users } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Journal' };
export const dynamic = 'force-dynamic';

const LABELS: Record<ActivityType, string> = {
  SIGN_UP: 'Création du compte', SIGN_IN: 'Connexion', SIGN_OUT: 'Déconnexion', UPDATE_PASSWORD: 'Mot de passe modifié',
  DELETE_ACCOUNT: 'Compte supprimé', UPDATE_ACCOUNT: 'Informations du compte modifiées', CREATE_TEAM: 'Création de l’espace',
  REMOVE_TEAM_MEMBER: 'Membre retiré', INVITE_TEAM_MEMBER: 'Invitation envoyée', ACCEPT_INVITATION: 'Invitation acceptée',
  LEAD_RECEIVED: 'Nouvelle demande reçue', REPLY_SENT: 'Réponse envoyée', FOLLOW_UP_SENT: 'Relance envoyée', LEAD_WON: 'Contrat signé',
  PROFILE_CREATED: 'Profil créé', PROFILE_REMOVED: 'Profil retiré', PROFILE_DEVICE_CONNECTED: 'Appareil connecté par QR code',
  PROFILE_DEVICES_SIGNED_OUT: 'Appareils d’un profil déconnectés',
};

const CATEGORY: Record<string, string> = { demande: 'Demande', couple: 'Conversation avec un client', administratif: 'Administratif', publicite: 'Publicité', autre: 'Autre' };
const DECIDED_BY: Record<string, string> = { regle: 'Règle', ia: 'IA', defaut: 'À vérifier' };

export default async function ActivityPage() {
  const { team } = await requireTeam();
  const [rows, mailRows, conflictLeads] = await Promise.all([
    db.select({ id: activityLogs.id, action: activityLogs.action, timestamp: activityLogs.timestamp, name: users.name, email: users.email })
      .from(activityLogs).leftJoin(users, eq(activityLogs.userId, users.id)).where(eq(activityLogs.teamId, team.id)).orderBy(desc(activityLogs.timestamp)).limit(100),
    db.select().from(mailItems).where(eq(mailItems.teamId, team.id)).orderBy(desc(mailItems.receivedAt)).limit(50),
    db.select().from(leads).where(eq(leads.teamId, team.id)),
  ]);
  const conflicting = conflictLeads.filter((lead) => lead.dateConflict);
  const format = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });
  return (
    <>
      <PageHeader title="Journal" description="Les 100 derniers événements de votre espace." />
      <Card className="mb-6">
        <CardHeader><CardTitle>E-mails analysés et classés</CardTitle><CardDescription>Les 50 derniers e-mails triés, avec le motif : une règle d’abord, l’IA seulement si aucune règle ne suffit.</CardDescription></CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y">
            {mailRows.length === 0 && <li className="text-muted-foreground px-6 py-6 text-sm">Aucun e-mail analysé.</li>}
            {mailRows.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
                <span className="min-w-0"><span className="font-medium">{CATEGORY[item.category] ?? item.category}</span>{item.subject ? <span className="text-muted-foreground"> : {item.subject}</span> : null}{item.reason ? <span className="text-muted-foreground block text-xs">{item.reason}</span> : null}</span>
                <span className="text-muted-foreground text-xs">{DECIDED_BY[item.decidedBy] ?? item.decidedBy}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card className="mb-6">
        <CardHeader><CardTitle>Brouillons rédigés et envoyés</CardTitle><CardDescription>Les réponses et relances parties, après votre validation.</CardDescription></CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y">
            {rows.filter((row) => row.action === 'REPLY_SENT' || row.action === 'FOLLOW_UP_SENT').length === 0 && <li className="text-muted-foreground px-6 py-6 text-sm">Aucun brouillon envoyé.</li>}
            {rows.filter((row) => row.action === 'REPLY_SENT' || row.action === 'FOLLOW_UP_SENT').map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
                <span className="font-medium">{LABELS[row.action as ActivityType] ?? row.action}</span>
                <span className="text-muted-foreground text-xs">{format.format(row.timestamp)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card className="mb-6">
        <CardHeader><CardTitle>Conflits de dates détectés</CardTitle><CardDescription>Dates de mariage déjà réservées ou en conflit.</CardDescription></CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y">
            {conflicting.length === 0 && <li className="text-muted-foreground px-6 py-6 text-sm">Aucun conflit détecté.</li>}
            {conflicting.map((lead) => (
              <li key={lead.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
                <span className="font-medium">{lead.coupleName}</span>
                <span className="text-muted-foreground text-xs">{lead.weddingDate ? formatWeddingDate(lead.weddingDate) : '—'}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card className="py-2"><CardContent className="px-0">
        <ul className="divide-y">
          {rows.length === 0 && <li className="text-muted-foreground px-6 py-6 text-sm">Aucun événement.</li>}
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
              <span><span className="font-medium">{automationActionLabel(row.action) ?? LABELS[row.action as ActivityType] ?? row.action}</span>{(row.name || row.email) && <span className="text-muted-foreground"> : {row.name || row.email}</span>}</span>
              <span className="text-muted-foreground text-xs">{format.format(row.timestamp)}</span>
            </li>
          ))}
        </ul>
      </CardContent></Card>
    </>
  );
}
