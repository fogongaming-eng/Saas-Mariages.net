import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { PageHeader } from '@/components/app/page-header';
import { GREETING_COOKIE, greetingMode } from '@/lib/greeting/mode';
import { requireTeam } from '@/lib/team';
import { SalutationForm } from './salutation-form';

export const metadata: Metadata = { title: 'Salutation' };
export const dynamic = 'force-dynamic';

/** Ce que l'Accueil dit à l'ouverture d'Aumatly : le calendrier écrit le mot, un texte au-dessus, ou rien. */
export default async function SalutationPage() {
  const { user } = await requireTeam();
  const mode = greetingMode((await cookies()).get(GREETING_COOKIE)?.value);
  const firstName = user.name?.trim().split(/\s+/)[0] || null;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Salutation" description="Ce que l’Accueil vous dit quand vous ouvrez Aumatly." />
      <SalutationForm current={mode} firstName={firstName} />
      <p className="text-muted-foreground text-xs">Ce choix vaut pour ce navigateur.</p>
    </div>
  );
}
