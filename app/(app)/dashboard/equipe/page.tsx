import type { Metadata } from 'next';
import { and, eq } from 'drizzle-orm';
import QRCode from 'qrcode';
import { MonitorSmartphone } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { invitations, teamMembers, users } from '@/lib/db/schema';
import { localNetworkUrls, shareableAppUrl } from '@/lib/network';
import { requireTeam } from '@/lib/team';
import { InviteForm, MemberJobForm, RemoveMemberButton } from './team-forms';
import { JOB_SUGGESTIONS } from '@/lib/production/labels';

export const metadata: Metadata = { title: 'Équipe' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { team, role, user, plan } = await requireTeam();
  const [members, pending] = await Promise.all([
    db.select({ id: teamMembers.id, role: teamMembers.role, job: teamMembers.job, userId: users.id, name: users.name, email: users.email })
      .from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id)).where(eq(teamMembers.teamId, team.id)),
    db.select().from(invitations).where(and(eq(invitations.teamId, team.id), eq(invitations.status, 'pending'))),
  ]);
  const isOwner = role === 'owner';
  // Les autres appareils (téléphone, tablette en cuisine) ouvrent Aumatly par l'adresse de cet ordinateur sur le Wi-Fi.
  const address = shareableAppUrl();
  const reachable = localNetworkUrls().length > 0 || !/localhost|127\.0\.0\.1/.test(address);
  const qr = reachable ? await QRCode.toString(address, { type: 'svg', margin: 1, color: { dark: '#050505', light: '#ffffff' } }) : null;
  return (
    <>
      <PageHeader title="Équipe" description={`Chacun a son accès, sur ses appareils. Votre forfait ${plan.name} comprend ${plan.maxMembers} utilisateur${plan.maxMembers > 1 ? 's' : ''}.`} />
      <datalist id="metiers-equipe">{JOB_SUGGESTIONS.map((job) => <option key={job} value={job} />)}</datalist>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Membres</CardTitle><CardDescription>Le métier de chacun sert à lui confier les bonnes tâches (recettes au cuisinier…).</CardDescription></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {members.map((member) => (
                <li key={member.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="bg-secondary text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{(member.name || member.email).charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{member.name || member.email}{member.userId === user.id && ' (vous)'}</p><p className="text-muted-foreground truncate text-xs">{member.email}</p></div>
                  <Badge variant={member.role === 'owner' ? 'secondary' : 'muted'}>{member.role === 'owner' ? 'Propriétaire' : 'Membre'}</Badge>
                  {isOwner
                    ? <MemberJobForm userId={member.userId} job={member.job} name={member.name || member.email} />
                    : member.job && <Badge variant="outline">{member.job}</Badge>}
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
        <div className="space-y-6">
          <Card className="h-fit">
            <CardHeader><CardTitle>Inviter un collaborateur</CardTitle><CardDescription>{isOwner ? 'Il recevra un lien pour créer son accès, à ouvrir sur son téléphone ou sa tablette.' : 'Seul un propriétaire peut inviter des membres.'}</CardDescription></CardHeader>
            <CardContent><InviteForm disabled={!isOwner} /></CardContent>
          </Card>
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><MonitorSmartphone className="size-4" aria-hidden /> Sur vos autres appareils</CardTitle>
              <CardDescription>
                {reachable
                  ? 'Sur le même Wi-Fi que cet ordinateur, scannez le code ou tapez l’adresse, puis connectez-vous avec votre accès. Aumatly doit rester lancé ici.'
                  : 'Cet ordinateur n’est relié à aucun réseau local : connectez-le au Wi-Fi pour ouvrir Aumatly sur vos autres appareils.'}
              </CardDescription>
            </CardHeader>
            {reachable && (
              <CardContent className="flex flex-wrap items-center gap-4">
                {qr && <div className="size-32 shrink-0 overflow-hidden rounded-lg bg-white p-1 [&>svg]:size-full" role="img" aria-label={`Code à scanner : ${address}`} dangerouslySetInnerHTML={{ __html: qr }} />}
                <p className="min-w-0 text-sm"><span className="text-muted-foreground block text-xs">Adresse</span><span className="font-mono text-base font-medium break-all">{address}</span></p>
              </CardContent>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
