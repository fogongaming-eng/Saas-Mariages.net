import type { Metadata } from 'next';
import { desc, eq } from 'drizzle-orm';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { activityLogs, ActivityType, users } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Journal' };
export const dynamic = 'force-dynamic';

const LABELS: Record<ActivityType, string> = {
  SIGN_UP: 'Création du compte', SIGN_IN: 'Connexion', SIGN_OUT: 'Déconnexion', UPDATE_PASSWORD: 'Mot de passe modifié',
  DELETE_ACCOUNT: 'Compte supprimé', UPDATE_ACCOUNT: 'Informations du compte modifiées', CREATE_TEAM: 'Création de l’espace',
  REMOVE_TEAM_MEMBER: 'Membre retiré', INVITE_TEAM_MEMBER: 'Invitation envoyée', ACCEPT_INVITATION: 'Invitation acceptée',
  LEAD_RECEIVED: 'Nouvelle demande reçue', REPLY_SENT: 'Réponse envoyée', FOLLOW_UP_SENT: 'Relance envoyée', LEAD_WON: 'Contrat signé',
};

export default async function ActivityPage() {
  const { team } = await requireTeam();
  const rows = await db.select({ id: activityLogs.id, action: activityLogs.action, timestamp: activityLogs.timestamp, name: users.name, email: users.email })
    .from(activityLogs).leftJoin(users, eq(activityLogs.userId, users.id)).where(eq(activityLogs.teamId, team.id)).orderBy(desc(activityLogs.timestamp)).limit(100);
  const format = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });
  return (
    <>
      <PageHeader title="Journal" description="Les 100 derniers événements de votre espace." />
      <Card className="py-2"><CardContent className="px-0">
        <ul className="divide-y">
          {rows.length === 0 && <li className="text-muted-foreground px-6 py-6 text-sm">Aucun événement.</li>}
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
              <span><span className="font-medium">{LABELS[row.action as ActivityType] ?? row.action}</span>{(row.name || row.email) && <span className="text-muted-foreground"> · {row.name || row.email}</span>}</span>
              <span className="text-muted-foreground text-xs">{format.format(row.timestamp)}</span>
            </li>
          ))}
        </ul>
      </CardContent></Card>
    </>
  );
}
