import type { Metadata } from 'next';
import { and, eq } from 'drizzle-orm';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { invitations, teamMembers, users } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { InviteForm, RemoveMemberButton } from './team-forms';

export const metadata: Metadata = { title: 'Équipe' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { team, role, user, plan } = await requireTeam();
  const [members, pending] = await Promise.all([
    db.select({ id: teamMembers.id, role: teamMembers.role, userId: users.id, name: users.name, email: users.email })
      .from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id)).where(eq(teamMembers.teamId, team.id)),
    db.select().from(invitations).where(and(eq(invitations.teamId, team.id), eq(invitations.status, 'pending'))),
  ]);
  const isOwner = role === 'owner';
  return (
    <>
      <PageHeader title="Équipe" description={`Votre forfait ${plan.name} comprend ${plan.maxMembers} utilisateur${plan.maxMembers > 1 ? 's' : ''}.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Membres</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {members.map((member) => (
                <li key={member.id} className="flex items-center gap-3 py-3">
                  <span className="bg-secondary text-primary flex size-9 items-center justify-center rounded-full text-xs font-semibold">{(member.name || member.email).charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{member.name || member.email}{member.userId === user.id && ' (vous)'}</p><p className="text-muted-foreground truncate text-xs">{member.email}</p></div>
                  <Badge variant={member.role === 'owner' ? 'secondary' : 'muted'}>{member.role === 'owner' ? 'Propriétaire' : 'Membre'}</Badge>
                  {isOwner && member.userId !== user.id && <RemoveMemberButton memberId={member.id} />}
                </li>
              ))}
              {pending.map((invitation) => (
                <li key={`invite-${invitation.id}`} className="text-muted-foreground flex items-center gap-3 py-3 text-sm">
                  <span className="flex size-9 items-center justify-center rounded-full border border-dashed">?</span>
                  <span className="flex-1 truncate">{invitation.email}</span>
                  <Badge variant="outline">Invitation envoyée</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><CardTitle>Inviter un collaborateur</CardTitle><CardDescription>{isOwner ? 'Il recevra un lien pour créer son accès.' : 'Seul un propriétaire peut inviter des membres.'}</CardDescription></CardHeader>
          <CardContent><InviteForm disabled={!isOwner} /></CardContent>
        </Card>
      </div>
    </>
  );
}
