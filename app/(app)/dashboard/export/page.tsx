import type { Metadata } from 'next';
import { Download, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Exporter mes données' };

export default function ExportPage() {
  return (
    <>
      <PageHeader title="Exporter mes données" description="Téléchargez les informations clés de votre espace au format CSV, lisible dans Excel, Numbers ou Google Sheets." />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4" /> Export complet de l’espace</CardTitle>
          <CardDescription>Un fichier unique avec une ligne par information, classée par type.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm">L’export comprend le profil de l’entreprise, les demandes, les e-mails triés (métadonnées uniquement), le catalogue tarifaire, les devis et les dates bloquées. Les messages e-mail complets et les jetons de connexion ne sont pas exportés.</p>
          <Button asChild><a href="/api/export"><Download /> Télécharger le CSV</a></Button>
        </CardContent>
      </Card>
    </>
  );
}
