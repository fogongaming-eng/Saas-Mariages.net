import 'server-only';

import { and, count, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { blockedDates, businessProfiles, destinations, leadMessages, leads, profileSuggestions } from '@/lib/db/schema';
import { isOAuthGoogle } from '@/lib/google/destination';
import { googleCredentials } from '@/lib/google/oauth';
import { setupSteps, type SetupStep } from '@/lib/onboarding';

/** État réel de la mise en place d'un prestataire (cinq petites requêtes, toutes filtrées sur team_id). */
export async function loadSetupSteps(teamId: number): Promise<SetupStep[]> {
  const [profile, [emailLead], dests, [{ value: dates }], [aiMessage], [{ value: leadCount }], [suggestion]] = await Promise.all([
    db.select({ offers: businessProfiles.offers, pricing: businessProfiles.pricing }).from(businessProfiles).where(eq(businessProfiles.teamId, teamId)).limit(1),
    db.select({ id: leads.id }).from(leads).where(and(eq(leads.teamId, teamId), inArray(leads.source, ['email', 'mariages_net']))).limit(1),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations).where(and(eq(destinations.teamId, teamId), eq(destinations.enabled, true))),
    db.select({ value: count() }).from(blockedDates).where(eq(blockedDates.teamId, teamId)),
    db.select({ id: leadMessages.id }).from(leadMessages).where(and(eq(leadMessages.teamId, teamId), eq(leadMessages.aiGenerated, true))).limit(1),
    db.select({ value: count() }).from(leads).where(eq(leads.teamId, teamId)),
    db.select({ status: profileSuggestions.status }).from(profileSuggestions).where(eq(profileSuggestions.teamId, teamId)).limit(1),
  ]);
  return setupSteps({
    hasProfile: Boolean(profile[0]?.offers?.trim() || profile[0]?.pricing?.trim()),
    profileSuggested: suggestion?.status === 'pret',
    receivedByEmail: Boolean(emailLead),
    googleConnected: dests.some((d) => isOAuthGoogle(d.kind, d.config)),
    googleAvailable: Boolean(googleCredentials()),
    blockedDates: dates,
    alertDestinations: dests.filter((d) => d.kind !== 'google').length,
    aiUsed: Boolean(aiMessage),
    hasLeads: leadCount > 0,
  });
}
