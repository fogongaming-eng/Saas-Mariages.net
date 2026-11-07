import type { Metadata } from 'next';
import { after } from 'next/server';
import { and, asc, eq, gte } from 'drizzle-orm';
import { AlertTriangle, Loader2, Sparkles, X } from 'lucide-react';
import { AutoRefresh } from '@/components/app/auto-refresh';
import { aiConfigured } from '@/lib/ai/draft';
import { googleDestinationsForTeam } from '@/lib/google/connection';
import { prefillProfile, profileSuggestionFor } from '@/lib/onboarding-ai/prefill';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { blockedDates, businessProfiles } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { addInstructionAction, dismissProfileSuggestionAction, removeBlockedDateAction, removeInstructionAction } from '../actions';
import { activeInstructions } from '@/lib/messaging/telegram';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BlockedDateForm, PrefillProfileButton, ProfileForm } from './forms';

export const metadata: Metadata = { title: 'Mon activité' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const { team, role } = await requireTeam();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const [profile, dates, instructions, suggestion, gmail] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select().from(blockedDates).where(and(eq(blockedDates.teamId, team.id), gte(blockedDates.day, today))).orderBy(asc(blockedDates.day)),
    activeInstructions(db, team.id),
    profileSuggestionFor(team.id),
    googleDestinationsForTeam(team.id, 'gmail'),
  ]);
  const current = profile[0] ?? null;
  const empty = !current?.trade?.trim() && !current?.offers?.trim() && !current?.description?.trim();
  const linked = gmail.some((row) => row.config.reconnect !== 'true');
  // Google relié, fiche vide, jamais préparée : Aumatly la prépare de lui-même, le prestataire n'aura qu'à valider.
  const autoStart = role === 'owner' && empty && !suggestion && linked;
  if (autoStart) after(() => prefillProfile(team.id, team.name, `auto:mise-en-place:${team.id}`).then(() => undefined));
  const preparing = autoStart || suggestion?.status === 'en_cours';
  const ready = suggestion?.status === 'pret' ? suggestion : null;
  return (
    <>
      <PageHeader title="Mon activité" description="L’IA s’appuie uniquement sur ces informations : plus elles sont précises, meilleures sont les réponses." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader><CardTitle>Votre activité</CardTitle><CardDescription>Offres, tarifs et ton utilisés dans chaque réponse.</CardDescription></CardHeader>
          <CardContent className="space-y-5">
            {preparing && (
              <div role="status" className="bg-muted/40 flex items-start gap-3 rounded-lg px-4 py-3 text-sm">
                <AutoRefresh />
                <Loader2 className="text-primary mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
                <span>Aumatly rassemble vos informations : signature et adresse Gmail, e-mails envoyés, demandes et tarifs{aiConfigured() ? ' (l’IA complète la présentation et les offres)' : ''}. La fiche s’affichera ici, prête à vérifier.</span>
              </div>
            )}
            {ready && (
              <div role="status" className="border-primary/40 bg-primary/5 space-y-2 rounded-lg border px-4 py-3 text-sm">
                <p className="flex items-center gap-2 font-medium"><Sparkles className="text-primary size-4" aria-hidden /> Fiche pré-remplie par Aumatly : relisez, corrigez, puis enregistrez.</p>
                {ready.sources.length > 0 && <p className="text-muted-foreground">D’après {ready.sources.join(', ')}. Les champs repérés « proposé » ne sont enregistrés que lorsque vous cliquez sur « Enregistrer le profil ».</p>}
                {ready.checks.map((check) => <p key={check} className="text-warning flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {check}</p>)}
                {role === 'owner' && <form action={dismissProfileSuggestionAction}><button type="submit" className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">Écarter la proposition</button></form>}
              </div>
            )}
            {suggestion?.status === 'echec' && suggestion.error && (
              <p role="alert" className="text-warning flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Pré-remplissage impossible : {suggestion.error}</p>
            )}
            {suggestion?.collectedAt && !preparing && (
              <p className="text-muted-foreground text-xs">
                Informations récupérées le {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(suggestion.collectedAt)}
                {suggestion.sources.length ? ` · d’après ${suggestion.sources.join(', ')}` : ''}.
              </p>
            )}
            {role === 'owner' && linked && !preparing && <PrefillProfileButton again={Boolean(suggestion?.collectedAt) || !empty} />}
            <ProfileForm key={ready ? `suggestion-${ready.updatedAt.toISOString()}` : 'profil'} teamName={team.name} profile={current} canEdit={role === 'owner'} suggestion={ready?.data ?? null} origins={ready?.origins ?? {}} />
          </CardContent>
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
