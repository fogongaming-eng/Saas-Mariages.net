import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { cn } from '@/lib/utils';
import { CsvImportForm, ManualLeadForm, PasteEmailForm } from './forms';

export const metadata: Metadata = { title: 'Nouvelle demande' };

const MODES = {
  email: { label: 'Coller un e-mail', title: 'Coller l’e-mail reçu', description: 'Aumatly lit le nom, les coordonnées, la date, le lieu et le message.' },
  manuel: { label: 'Saisie manuelle', title: 'Saisir une demande', description: 'Pour une demande reçue par téléphone, sur un salon ou ailleurs.' },
  import: { label: 'Import CSV', title: 'Importer des demandes', description: 'Les colonnes Nom, E-mail, Téléphone, Date, Lieu, Invités et Message sont reconnues automatiquement. Les doublons sont ignorés.' },
} as const;

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ mode?: string; telephone?: string }> }) {
  const { mode: rawMode, telephone } = await searchParams;
  // Depuis la fiche d'appel : saisie manuelle, numéro déjà rempli.
  const mode = (rawMode && rawMode in MODES ? rawMode : telephone ? 'manuel' : 'email') as keyof typeof MODES;
  return (
    <>
      <PageHeader title="Ajouter une demande" description={<>Astuce : avec la <Link href="/dashboard/automatisations" className="text-primary underline">réception automatique</Link>, vos demandes Mariages.net arrivent seules.</>} />
      <nav className="mb-5 flex flex-wrap gap-1" aria-label="Mode d’ajout">
        {(Object.keys(MODES) as (keyof typeof MODES)[]).map((key) => (
          <Link key={key} href={`?mode=${key}`} className={cn('rounded-full px-3 py-1.5 text-sm', key === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>{MODES[key].label}</Link>
        ))}
      </nav>
      <Card className="max-w-3xl">
        <CardHeader><CardTitle>{MODES[mode].title}</CardTitle><CardDescription>{MODES[mode].description}</CardDescription></CardHeader>
        <CardContent>{mode === 'email' ? <PasteEmailForm /> : mode === 'manuel' ? <ManualLeadForm phone={telephone?.slice(0, 40)} /> : <CsvImportForm />}</CardContent>
      </Card>
    </>
  );
}
