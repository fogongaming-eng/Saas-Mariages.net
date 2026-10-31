import type { Metadata } from 'next';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { GoogleDocumentEditor } from '@/components/app/google-document-editor';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { googleDocumentsForTeam, readGoogleDocumentForTeam } from '@/lib/google/documents';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Documents Google' };
export const dynamic = 'force-dynamic';

export default async function DocumentsPage() {
  const { team } = await requireTeam();
  const [targets, leadsForTeam] = await Promise.all([
    googleDocumentsForTeam(team.id),
    db.select({ id: leads.id, coupleName: leads.coupleName, weddingDate: leads.weddingDate })
      .from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)).limit(100),
  ]);
  const documents = await Promise.all(targets.map(async (target: any) => {
    try {
      const document = await readGoogleDocumentForTeam(team.id, target.destinationId);
      return { ...target, ...document, error: null };
    } catch (error) {
      return { ...target, title: 'Document Google', content: '', error: error instanceof Error ? error.message : 'Google Docs est indisponible.' };
    }
  }));

  return (
    <>
      <PageHeader title="Documents Google" description="Ouvrez, modifiez et enregistrez les documents reliés à votre compte Google." />
      {documents.length === 0 ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-sm">Aucun document Google n’est encore relié à cet espace.</p>
          <Button asChild variant="outline"><Link href="/dashboard/automatisations">Relier Google Docs dans Connexions</Link></Button>
        </div>
      ) : (
        <div className="space-y-8 border-t pt-6">
          {documents.map((document: any) => document.error ? (
            <section key={document.destinationId} className="space-y-3 border-b pb-6" role="alert">
              <h2 className="font-semibold">{document.email}</h2>
              <p className="text-destructive text-sm">{document.error}</p>
              <Button asChild variant="outline"><Link href={`/api/google/start?services=docs`}>Reconnecter Google Docs</Link></Button>
            </section>
          ) : (
            <GoogleDocumentEditor
              key={document.destinationId}
              document={document}
              leads={leadsForTeam}
              aiReady={aiConfigured()}
              requestKey={randomUUID()}
            />
          ))}
        </div>
      )}
    </>
  );
}