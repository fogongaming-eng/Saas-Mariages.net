import type { Metadata } from 'next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { requireTeam } from '@/lib/team';
import { db } from '@/lib/db/drizzle';
import { accounts } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { LOGIN_PROVIDERS } from '@/lib/auth/providers';
import { AccountForm, DeleteAccountForm, PasswordForm } from './forms';

export const metadata: Metadata = { title: 'Compte' };

export default async function AccountPage() {
  const { user } = await requireTeam();
  const linked = await db.select({ providerId: accounts.providerId, password: accounts.password }).from(accounts).where(eq(accounts.userId, user.id));
  const hasPassword = linked.some((row) => row.providerId === 'credential' && row.password);
  const social = LOGIN_PROVIDERS.filter((provider) => linked.some((row) => row.providerId === provider.id)).map((provider) => provider.label);
  return (
    <>
      <PageHeader title="Compte" description="Vos informations de connexion." />
      <div className="space-y-6">
        <Card><CardHeader><CardTitle>Informations</CardTitle></CardHeader><CardContent><AccountForm name={user.name ?? ''} email={user.email} /></CardContent></Card>
        <Card>
          <CardHeader>
            <CardTitle>Connexion</CardTitle>
            <CardDescription>
              {social.length > 0 ? `Connexion avec ${social.join(', ')} active. ` : ''}
              {user.emailVerified ? 'Adresse e-mail confirmée.' : 'Adresse e-mail pas encore confirmée.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasPassword ? <PasswordForm /> : <p className="text-muted-foreground text-sm">Pas de mot de passe : vous vous connectez avec {social.join(', ') || 'un service externe'}. Pour en ajouter un, utilisez « Mot de passe oublié » sur la page de connexion.</p>}
          </CardContent>
        </Card>
        <Card className="border-destructive/30">
          <CardHeader><CardTitle className="text-destructive">Supprimer le compte</CardTitle><CardDescription>Si vous êtes le dernier membre de l’espace, l’abonnement est résilié et toutes les demandes, modèles et réglages sont effacés. Action irréversible.</CardDescription></CardHeader>
          <CardContent><DeleteAccountForm hasPassword={hasPassword} /></CardContent>
        </Card>
      </div>
    </>
  );
}
