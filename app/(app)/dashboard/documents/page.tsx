import type { Metadata } from 'next';
import { randomUUID } from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { GoogleDocumentEditor } from '@/components/app/google-document-editor';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { googleDocumentsForTeam, readGoogleDocumentForTeam } from '@/lib/google/documents';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Documents Google' };
export const dynamic = 'force-dynamic';

export default async function DocumentsPage() {
  const { team } = await requireTeam();
  // Compte relié avant la création automatique du document Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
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
          <p className="text-sm">Google Docs n’est pas encore relié à cet espace. Une seule autorisation relie Docs et toutes vos applications Google.</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </div>
      ) : (
        <div className="space-y-8 border-t pt-6">
          {documents.map((document: any) => document.error ? (
            <section key={document.destinationId} className="space-y-3 border-b pb-6" role="alert">
              <h2 className="font-semibold">{document.email}</h2>
              <p className="text-destructive text-sm">{document.error}</p>
              <Button asChild variant="outline"><a href="/api/google/start">Reconnecter Google</a></Button>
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