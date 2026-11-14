import type { Metadata } from 'next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { requireTeam } from '@/lib/team';
import { AccountForm, DeleteAccountForm, PasswordForm } from './forms';

export const metadata: Metadata = { title: 'Mon compte' };

export default async function AccountPage() {
  const { user } = await requireTeam();
  return (
    <>
      <PageHeader title="Mon compte" description="Vos informations de connexion." />
      <div className="space-y-6">
        <Card><CardHeader><CardTitle>Informations</CardTitle></CardHeader><CardContent><AccountForm name={user.name ?? ''} email={user.email} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Mot de passe</CardTitle><CardDescription>10 caractères minimum.</CardDescription></CardHeader><CardContent><PasswordForm /></CardContent></Card>
        <Card className="border-destructive/30">
          <CardHeader><CardTitle className="text-destructive">Supprimer le compte</CardTitle><CardDescription>Si vous êtes le dernier membre de l’espace, l’abonnement est résilié et toutes les demandes, modèles et réglages sont effacés. Action irréversible.</CardDescription></CardHeader>
          <CardContent><DeleteAccountForm /></CardContent>
        </Card>
      </div>
    </>
  );
}
