import type { Metadata } from 'next';
import { and, asc, eq, gte } from 'drizzle-orm';
import { X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { blockedDates, businessProfiles } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { addInstructionAction, removeBlockedDateAction, removeInstructionAction } from '../actions';
import { activeInstructions } from '@/lib/messaging/telegram';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BlockedDateForm, ProfileForm } from './forms';

export const metadata: Metadata = { title: 'Profil & agenda' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const { team, role } = await requireTeam();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const [profile, dates, instructions] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select().from(blockedDates).where(and(eq(blockedDates.teamId, team.id), gte(blockedDates.day, today))).orderBy(asc(blockedDates.day)),
    activeInstructions(db, team.id),
  ]);
  return (
    <>
      <PageHeader title="Profil & agenda" description="L’IA s’appuie uniquement sur ces informations : plus elles sont précises, meilleures sont les réponses." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader><CardTitle>Votre activité</CardTitle><CardDescription>Offres, tarifs et ton utilisés dans chaque réponse.</CardDescription></CardHeader>
          <CardContent><ProfileForm teamName={team.name} profile={profile[0] ?? null} canEdit={role === 'owner'} /></CardContent>
        </Card>
        <div className="space-y-6">
        <Card id="agenda" className="h-fit scroll-mt-6">
          <CardHeader><CardTitle>Dates déjà réservées</CardTitle><CardDescription>Les demandes sur ces dates sont signalées.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <BlockedDateForm />
            <ul className="divide-y">
              {dates.length === 0 && <li className="text-muted-foreground py-2 text-sm">Aucune date bloquée à venir.</li>}
              {dates.map((date) => (
                <li key={date.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span><span className="font-medium">{formatWeddingDate(date.day)}</span>{date.note && <span className="text-muted-foreground block text-xs">{date.note}</span>}</span>
                  <form action={removeBlockedDateAction}><input type="hidden" name="id" value={date.id} /><button type="submit" aria-label="Débloquer" className="text-muted-foreground hover:text-destructive"><X className="size-4" /></button></form>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card id="consignes" className="h-fit scroll-mt-6">
          <CardHeader><CardTitle>Consignes pour l’IA</CardTitle><CardDescription>Appliquées à chaque réponse. Vous pouvez aussi les écrire au robot Aumatly sur Telegram.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {role === 'owner' && (
              <form action={addInstructionAction} className="flex gap-2">
                <Input name="text" maxLength={500} placeholder="Ex. Toujours proposer un appel visio" aria-label="Nouvelle consigne" required />
                <Button type="submit" variant="outline">Ajouter</Button>
              </form>
            )}
            <ul className="divide-y">
              {instructions.length === 0 && <li className="text-muted-foreground py-2 text-sm">Aucune consigne pour l’instant.</li>}
              {instructions.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-2 py-2.5 text-sm">
                  <span>{row.text}{row.source === 'telegram' && <span className="text-muted-foreground block text-xs">Reçue sur Telegram</span>}</span>
                  {role === 'owner' && <form action={removeInstructionAction}><input type="hidden" name="id" value={row.id} /><button type="submit" aria-label="Retirer la consigne" className="text-muted-foreground hover:text-destructive"><X className="size-4" /></button></form>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        </div>
      </div>
    </>
  );
}
