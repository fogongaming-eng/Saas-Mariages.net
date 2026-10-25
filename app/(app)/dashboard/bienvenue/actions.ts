'use server';

import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { z } from '@/lib/zod';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, leadMessages, templates } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { createAiDraft, createLead } from '@/lib/leads/service';
import { renderTemplate } from '@/lib/leads/render';

const schema = z.object({
  trade: z.string().trim().min(2, 'Indiquez votre métier.').max(100),
  city: z.string().trim().max(100).optional(),
  offers: z.string().trim().max(5000).optional(),
});

/** Étape 1 : l'essentiel de l'activité, utilisé par l'IA dès la première réponse. */
export async function welcomeProfileAction(_: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const { team, role } = await requireTeam();
  if (role === 'owner') {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const data = { trade: parsed.data.trade, city: parsed.data.city || null, offers: parsed.data.offers || null };
    await db.insert(businessProfiles).values({ teamId: team.id, ...data })
      .onConflictDoUpdate({ target: businessProfiles.teamId, set: { ...data, updatedAt: new Date() } });
  }
  redirect('/dashboard/bienvenue?etape=2');
}

/** Étape 3 : une demande d'exemple avec sa réponse déjà préparée (IA, ou modèle si l'IA est absente). */
export async function welcomeSampleAction() {
  const { team, user } = await requireTeam();
  const day = new Date(Date.now() + 300 * 86_400_000).toISOString().slice(0, 10);
  const lead = await createLead(team, {
    coupleName: 'Camille et Julien (exemple)', email: null, phone: '06 00 00 00 00', weddingDate: day, guests: 90, location: 'Lyon', budget: 2500,
    message: 'Bonjour, nous nous marions l’an prochain et cherchons un prestataire disponible à cette date. Pouvez-vous nous envoyer vos offres et vos tarifs ? Merci d’avance, Camille et Julien.',
  }, { source: 'exemple', externalId: `exemple-${Date.now()}`, userId: user.id });
  if (!lead) redirect('/dashboard');
  const draft = await createAiDraft(team, lead, 'reponse');
  if (!draft.ok) {
    const [template] = await db.select().from(templates).where(and(eq(templates.teamId, team.id), eq(templates.kind, 'reponse'))).orderBy(asc(templates.id)).limit(1);
    const [profile] = await db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1);
    if (template) {
      await db.insert(leadMessages).values({
        teamId: team.id, leadId: lead.id, kind: 'draft',
        subject: renderTemplate(template.subject, lead, { name: team.name, signature: profile?.signature }),
        body: renderTemplate(template.body, lead, { name: team.name, signature: profile?.signature }),
      });
    }
  }
  redirect(`/dashboard/demandes/${lead.id}?exemple=1`);
}
