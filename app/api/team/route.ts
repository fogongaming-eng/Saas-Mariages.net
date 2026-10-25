import { getTeamForUser } from '@/lib/db/queries';

export const dynamic = 'force-dynamic';

// Nom, forfait et membres ; jamais les identifiants Stripe ni l'adresse de réception secrète.
export async function GET() {
  const team = await getTeamForUser();
  if (!team) return Response.json(null, { status: 401 });
  return Response.json({
    id: team.id, name: team.name, planName: team.planName, subscriptionStatus: team.subscriptionStatus,
    members: team.teamMembers.map((member) => ({ id: member.id, role: member.role, user: member.user })),
  });
}
