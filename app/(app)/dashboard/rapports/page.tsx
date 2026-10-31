import type { Metadata } from 'next';
import { eq, sql } from 'drizzle-orm';
import { Check, CircleHelp, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, leads, quotes } from '@/lib/db/schema';
import { normalizeTargets, type Criterion, type Metrics } from '@/lib/ai/report';
import { latestReport } from '@/lib/reports/service';
import { requireTeam } from '@/lib/team';
import { AdoptButton, CriteriaForm, GenerateButton } from './report-forms';

export const metadata: Metadata = { title: 'Rapports' };
export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const { team, role } = await requireTeam();
  const [report, profile, leadRows, quoteRows] = await Promise.all([
    latestReport(team.id),
    db.select({ evaluation: businessProfiles.evaluation }).from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select().from(leads).where(eq(leads.teamId, team.id)),
    db.select().from(quotes).where(eq(quotes.teamId, team.id)),
  ]);
  const evaluation = profile[0]?.evaluation ?? {};
  const targets = normalizeTargets(evaluation.targets);
  const metrics = report?.metrics as unknown as Metrics | undefined;
  const conversionReceived = leadRows.length;
  // Devis préparés : chaque couple qui a reçu au moins un devis d'Aumatly (l'envoi au couple n'est pas suivi).
  const conversionQuotesSent = new Set(quoteRows.map((quote) => quote.leadId)).size;
  const conversionSigned = leadRows.filter((lead) => lead.status === 'gagne').length;
  const responseDelays = leadRows
    .filter((lead) => lead.firstResponseAt && lead.createdAt)
    .map((lead) => (new Date(lead.firstResponseAt!).getTime() - new Date(lead.createdAt).getTime()) / 3600000);
  const avgResponseHours = responseDelays.length ? Math.round(responseDelays.reduce((sum, value) => sum + value, 0) / responseDelays.length) : null;
  // En devis : dernier devis de chaque demande encore ouverte. Signé : montants signés des demandes gagnées (€).
  const openLeads = new Set(leadRows.filter((lead) => lead.status !== 'gagne' && lead.status !== 'perdu').map((lead) => lead.id));
  const latestQuote = new Map<number, number>();
  for (const quote of [...quoteRows].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))) {
    if (openLeads.has(quote.leadId) && !latestQuote.has(quote.leadId)) latestQuote.set(quote.leadId, quote.totalCents);
  }
  const forecastCents = [...latestQuote.values()].reduce((sum, value) => sum + value, 0);
  const signedCents = leadRows.filter((lead) => lead.status === 'gagne').reduce((sum, lead) => sum + (lead.signedAmount ?? 0) * 100, 0);
  const criteria = (report?.criteria ?? []) as unknown as Criterion[];

  return (
    <>
      <PageHeader title="Rapports" description="Chaque semaine, l’IA analyse vos échanges : ce qui fonctionne, ce qui ne fonctionne pas, et ce qu’il faut améliorer. Le rapport est aussi envoyé à vos destinations (Discord, Telegram, Google Docs…)."><GenerateButton /></PageHeader>

      <Card className="mb-6">
        <CardHeader><CardTitle>Entonnoir de conversion</CardTitle><CardDescription>Demandes reçues → couples avec un devis → signés.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div><p className="text-muted-foreground text-sm">Demandes reçues</p><p className="text-2xl font-semibold">{conversionReceived}</p></div>
          <div><p className="text-muted-foreground text-sm">Avec un devis</p><p className="text-2xl font-semibold">{conversionQuotesSent}</p></div>
          <div><p className="text-muted-foreground text-sm">Signés</p><p className="text-2xl font-semibold">{conversionSigned}</p></div>
        </CardContent>
      </Card>
      <Card className="mb-6">
        <CardHeader><CardTitle>Performance commerciale</CardTitle><CardDescription>Délai moyen de la première réponse, montant en devis sur les demandes ouvertes, montant signé.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div><p className="text-muted-foreground text-sm">Délai moyen de réponse</p><p className="text-2xl font-semibold">{avgResponseHours == null ? '—' : `${avgResponseHours} h`}</p></div>
          <div><p className="text-muted-foreground text-sm">En devis (demandes ouvertes)</p><p className="text-2xl font-semibold">{(forecastCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</p></div>
          <div><p className="text-muted-foreground text-sm">Signé</p><p className="text-2xl font-semibold">{(signedCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</p></div>
        </CardContent>
      </Card>
      {!report || !metrics ? (
        <Card><CardContent className="text-muted-foreground px-5 py-6 text-sm">Aucun rapport pour l’instant : le premier est généré automatiquement, ou tout de suite avec le bouton ci-dessus.</CardContent></Card>
      ) : (
        <div className="grid gap-6">
          <Card>
            <CardHeader><CardTitle>Du {metrics.periodStart} au {metrics.periodEnd}</CardTitle><CardDescription>{metrics.received} demande(s) reçue(s) · {metrics.answered} répondue(s) · {metrics.won} signée(s) · {metrics.lost} perdue(s){metrics.signedTotal > 0 ? ` · ${metrics.signedTotal.toLocaleString('fr-FR')} € signés` : ''}</CardDescription></CardHeader>
            <CardContent className="space-y-6">
              {report.narrative && <pre className="font-sans text-sm whitespace-pre-wrap">{report.narrative}</pre>}
              <ul className="divide-y rounded-lg border">
                {criteria.map((criterion) => (
                  <li key={criterion.key} className="flex items-center gap-3 px-4 py-3 text-sm">
                    {criterion.status === 'ok' ? <Check className="text-success size-4" /> : criterion.status === 'ko' ? <X className="text-destructive size-4" /> : <CircleHelp className="text-muted-foreground size-4" />}
                    <span className="flex-1">{criterion.label}</span>
                    <span className="text-muted-foreground">{criterion.actual ?? 'n/d'}{criterion.unit ? ` ${criterion.unit}` : ''} · objectif {criterion.direction === 'max' ? '≤' : '≥'} {criterion.target}{criterion.unit ? ` ${criterion.unit}` : ''}</span>
                  </li>
                ))}
              </ul>
              <div className="grid gap-6 md:grid-cols-3">
                {([['Ce qui fonctionne', report.diagnosis.works], ['Ce qui ne fonctionne pas', report.diagnosis.fails], ['À faire', report.diagnosis.actions]] as const).map(([title, items]) => (
                  <div key={title}><p className="mb-2 font-medium">{title}</p>{items.length === 0 ? <p className="text-muted-foreground text-sm">—</p> : <ul className="text-muted-foreground list-disc space-y-1.5 pl-4 text-sm">{items.map((item) => <li key={item}>{item}</li>)}</ul>}</div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Objectifs proposés par l’IA</CardTitle><CardDescription>Déduits de vos résultats réels : un cran mieux que l’existant, jamais moins exigeants que vos objectifs actuels.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <ul className="text-muted-foreground text-sm">
                <li>Délai médian de réponse : ≤ {(report.suggestedTargets as Record<string, number>).medianResponseHours} h</li>
                <li>Demandes traitées sous 24 h : ≥ {(report.suggestedTargets as Record<string, number>).answeredWithin24hPct} %</li>
                <li>Taux de signature : ≥ {(report.suggestedTargets as Record<string, number>).winRatePct} %</li>
              </ul>
              {role === 'owner' && <AdoptButton />}
            </CardContent>
          </Card>
        </div>
      )}
      <Card className="mt-6">
        <CardHeader><CardTitle>Vos critères d’évaluation</CardTitle><CardDescription>Fixez vos objectifs et vos consignes : l’IA évalue chaque rapport avec eux. Sans réglage, des objectifs usuels sont appliqués.</CardDescription></CardHeader>
        <CardContent><CriteriaForm targets={targets} notes={evaluation.notes ?? ''} canEdit={role === 'owner'} /></CardContent>
      </Card>
    </>
  );
}
