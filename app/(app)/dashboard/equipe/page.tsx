import type { Metadata } from 'next';
import Link from 'next/link';
import { and, eq, isNull } from 'drizzle-orm';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { invitations, teamMembers, users } from '@/lib/db/schema';
import { localNetworkUrls, shareableAppUrl } from '@/lib/network';
import { requireTeam } from '@/lib/team';
import { isProfileEmail, profileUsage } from '@/lib/team/profiles';
import { InviteForm, MemberJobForm, NewProfileForm, ProfileQrButton, RemoveProfileButton, SignOutDevicesButton } from './team-forms';
import { JOB_SUGGESTIONS } from '@/lib/production/labels';

export const metadata: Metadata = { title: 'Profils' };
export const dynamic = 'force-dynamic';

export default async function ProfilesPage() {
  const { team, role, user, plan } = await requireTeam();
  const [members, pending, usage] = await Promise.all([
    db.select({ id: teamMembers.id, role: teamMembers.role, job: teamMembers.job, userId: users.id, name: users.name, email: users.email, kind: users.kind, image: users.image })
      .from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id)).where(and(eq(teamMembers.teamId, team.id), isNull(users.deletedAt))),
    db.select().from(invitations).where(and(eq(invitations.teamId, team.id), eq(invitations.status, 'pending'))),
    profileUsage(team.id, plan),
  ]);
  const isOwner = role === 'owner';
  const full = usage.used >= usage.max;
  // Les appareils de l'équipe rejoignent cet ordinateur par le Wi-Fi : sans réseau local, le QR code ne mènerait nulle part.
  const address = shareableAppUrl();
  const reachable = localNetworkUrls().length > 0 || !/localhost|127\.0\.0\.1/.test(address);
  const sorted = [...members].sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner') || (a.name || a.email).localeCompare(b.name || b.email, 'fr'));
  return (
    <>
      <PageHeader
        title="Profils"
        description={`Un profil par personne (cuisine, service, coordination…) : chacun reçoit ses tâches et y répond. Un appareil se connecte à un profil en scannant son QR code. Votre offre ${plan.name} comprend ${usage.max} profil${usage.max > 1 ? 's' : ''} (${usage.used} utilisé${usage.used > 1 ? 's' : ''}).`}
      />
      <datalist id="metiers-equipe">{JOB_SUGGESTIONS.map((job) => <option key={job} value={job} />)}</datalist>
      {!reachable && (
        <p role="note" className="bg-warning/10 mb-6 rounded-lg px-4 py-3 text-sm">
          Cet ordinateur n’est relié à aucun réseau local : connectez-le au Wi-Fi pour que les téléphones et tablettes puissent s’y connecter.
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Profils de l’équipe</CardTitle>
            <CardDescription>Le métier de chacun sert à lui confier les bonnes tâches. Le nombre de profils est limité par l’offre, pas le nombre d’appareils.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {sorted.map((member) => {
                const label = member.name || (isProfileEmail(member.email) ? 'Profil sans nom' : member.email);
                const self = member.userId === user.id;
                const canConnect = self || (isOwner && member.role !== 'owner');
                return (
                  <li key={member.id} className="space-y-3 py-4">
                    <div className="flex flex-wrap items-center gap-3">
                      {member.image
                        ? <img src={member.image} alt="" className="size-10 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                        : <span className="bg-secondary text-primary flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold">{label.charAt(0).toUpperCase()}</span>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{label}{self && ' (vous)'}</p>
                        <p className="text-muted-foreground truncate text-xs">{member.kind === 'profil' ? 'Profil ouvert par QR code' : member.email}</p>
                      </div>
                      <Badge variant={member.role === 'owner' ? 'secondary' : 'muted'}>{member.role === 'owner' ? 'Propriétaire' : member.kind === 'profil' ? 'Profil' : 'Compte e-mail'}</Badge>
                      {!isOwner && member.job && <Badge variant="outline">{member.job}</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-[3.25rem]">
                      {isOwner && <MemberJobForm userId={member.userId} job={member.job} name={label} />}
                      {canConnect && <ProfileQrButton userId={member.userId} name={label} self={self} offline={!reachable} />}
                      {(self || (isOwner && member.role !== 'owner')) && <SignOutDevicesButton userId={member.userId} />}
                      {isOwner && !self && member.role !== 'owner' && <RemoveProfileButton userId={member.userId} name={label} />}
                    </div>
                  </li>
                );
              })}
              {pending.map((invitation) => (
                <li key={`invite-${invitation.id}`} className="text-muted-foreground flex items-center gap-3 py-4 text-sm">
                  <span className="flex size-10 items-center justify-center rounded-full border border-dashed">?</span>
                  <span className="flex-1 truncate">{invitation.email}</span>
                  <Badge variant="outline">Invitation envoyée</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Nouveau profil</CardTitle>
              <CardDescription>{isOwner ? 'Un nom et un métier : le profil s’ouvre ensuite sur son téléphone ou sa tablette en scannant un QR code.' : 'Seul le propriétaire du compte crée des profils.'}</CardDescription>
            </CardHeader>
            <CardContent>
              <NewProfileForm
                disabled={!isOwner || full}
                limitNote={full ? `Les ${usage.max} profils de votre offre ${plan.name} sont utilisés.` : null}
              />
              {full && isOwner && <Link href="/dashboard/abonnement" className="text-muted-foreground mt-3 inline-block text-sm underline-offset-4 hover:underline">Voir les offres</Link>}
            </CardContent>
          </Card>
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Ou inviter par e-mail</CardTitle>
              <CardDescription>{isOwner ? 'La personne crée son propre accès (e-mail et mot de passe) depuis le lien reçu.' : 'Seul un propriétaire peut inviter des membres.'}</CardDescription>
            </CardHeader>
            <CardContent><InviteForm disabled={!isOwner || full} /></CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
