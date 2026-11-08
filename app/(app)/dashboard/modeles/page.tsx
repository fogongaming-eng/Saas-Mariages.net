import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { templates } from '@/lib/db/schema';
import { TEMPLATE_VARIABLES } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { TemplateList } from './template-form';

export const metadata: Metadata = { title: 'Modèles de réponse' };
export const dynamic = 'force-dynamic';

export default async function TemplatesPage() {
  const { team } = await requireTeam();
  const rows = await db.select().from(templates).where(eq(templates.teamId, team.id)).orderBy(asc(templates.kind), asc(templates.name));
  return (
    <>
      <PageHeader title="Modèles de réponse" description="Vos réponses types, complétées avec les informations de chaque client." />
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <TemplateList templates={rows} />
        <Card className="h-fit gap-4">
          <CardHeader><CardTitle>Variables disponibles</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {TEMPLATE_VARIABLES.map(([token, label]) => <li key={token} className="flex justify-between gap-2"><code className="bg-muted rounded px-1.5 py-0.5 text-xs">{token}</code><span className="text-muted-foreground text-right">{label}</span></li>)}
            </ul>
            <p className="text-muted-foreground mt-4 text-xs">Les relances automatiques reprennent votre dernier modèle de type Relance.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
