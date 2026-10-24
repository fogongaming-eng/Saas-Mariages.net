import { getUser } from '@/lib/db/queries';

export const dynamic = 'force-dynamic';

// Uniquement des champs affichables : jamais d'empreinte de mot de passe ni de donnée interne.
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json(null, { status: 401 });
  return Response.json({ id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified, image: user.image, role: user.role });
}
