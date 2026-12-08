import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { filtreEmailsSchema, listerEmails } from '@/lib/portail/emails';

export const dynamic = 'force-dynamic';

/** E-mails triés de l'espace : `?categorie=demande&q=…&page=2&jour=2026-12-08&verifier=1&tri=ia`. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const params = new URL(request.url).searchParams;
  const filtre = filtreEmailsSchema.parse({
    categorie: params.get('categorie'), q: params.get('q') ?? '', page: params.get('page') ?? 1, jour: params.get('jour'),
    verifier: params.get('verifier') === '1', tri: params.get('tri'),
  });
  return json(await listerEmails(contexte.team.id, filtre));
}
