import type { Metadata } from 'next';
import { and, eq, gte, sql } from 'drizzle-orm';
import { CheckCircle2, CircleAlert, Sparkles } from 'lucide-react';
import { AiKeyForm } from '@/components/app/ai-key-form';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { agentRuns } from '@/lib/db/schema';
import { adminEmails } from '@/lib/admin/service';
import { aiProviderSummary } from '@/lib/ai/provider';
import { mayManageInstanceKey } from '@/lib/ai/key-format';
import { localEnvPath } from '@/lib/ai/key-store';
import { cloudConfig } from '@/lib/ai/cloud';
import { checkAi } from '@/lib/integrations/doctor';
import { getUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Intelligence artificielle' };
export const dynamic = 'force-dynamic';

const STATE: Record<string, { label: string; variant: 'success' | 'warning' | 'muted' }> = {
  operationnelle: { label: 'Opérationnelle', variant: 'success' },
  erreur: { label: 'À corriger', variant: 'warning' },
  action_manuelle: { label: 'Action à faire', variant: 'warning' },
  facultative: { label: 'Non configurée', variant: 'muted' },
};

/** L'IA qui travaille pour vous : laquelle, son état vérifié en direct, sa consommation du mois. La clé n'est jamais affichée. */
export default async function AiSettingsPage() {
  const { team, plan, user, role } = await requireTeam();
  // Le champ « Coller la clé » : sur une installation locale, pour son responsable seulement.
  const canPaste = Boolean(localEnvPath()) && mayManageInstanceKey(user.email, role, adminEmails());
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [check, usage, [runs]] = await Promise.all([
    checkAi({ env: process.env }),
    getUsage(team.id),
    db.select({ count: sql<number>`count(*)::int`, tokens: sql<number>`coalesce(sum(${agentRuns.tokens}), 0)::int`, cents: sql<number>`coalesce(sum(${agentRuns.costCents}), 0)::int` })
      .from(agentRuns).where(and(eq(agentRuns.teamId, team.id), gte(agentRuns.startedAt, monthStart))),
  ]);
  const providers = aiProviderSummary();
  const cloud = cloudConfig('data');
  const state = STATE[check.state] ?? STATE.facultative!;
  return (
    <>
      <PageHeader title="Intelligence artificielle" description="L’IA qui trie vos e-mails, préremplit votre espace, prépare les tâches et rédige vos réponses. Chaque appel est tracé et plafonné." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2"><Sparkles className="size-4" aria-hidden /> IA en service <Badge variant={state.variant}>{state.label}</Badge></CardTitle>
            <CardDescription>{check.detail}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-muted-foreground text-xs">Tâches de données (tri, préremplissage, tâches)</dt><dd className="mt-0.5 font-medium">{providers.data ? `${providers.data.label} · ${providers.data.model}` : 'Aucune'}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Drive et longs documents</dt><dd className="mt-0.5 font-medium">{providers.drive ? `${providers.drive.label} · ${providers.drive.model}` : 'Aucune'}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Clé du fournisseur</dt><dd className="mt-0.5">{cloud ? <span className="text-success flex items-center gap-1.5"><CheckCircle2 className="size-4" aria-hidden /> Présente (jamais affichée)</span> : <span className="text-muted-foreground flex items-center gap-1.5"><CircleAlert className="size-4" aria-hidden /> Aucune clé</span>}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Ce mois-ci</dt><dd className="mt-0.5">{runs?.count ?? 0} exécution{(runs?.count ?? 0) > 1 ? 's' : ''} · {(runs?.tokens ?? 0).toLocaleString('fr-FR')} jetons · {((runs?.cents ?? 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Réponses IA ce mois</dt><dd className="mt-0.5">{usage.aiDrafts} / {plan.aiDraftsPerMonth}</dd></div>
            </dl>
            {check.todo && (
              <p className="bg-warning/10 rounded-lg px-3 py-2">
                {canPaste && (check.state === 'facultative' || check.state === 'erreur')
                  ? (check.state === 'erreur' ? `${check.detail} Créez-en une nouvelle et collez-la dans la carte « Clé Gemini ».` : 'Recommandé : collez une clé Gemini dans la carte d’à côté, Aumatly fait le reste.')
                  : check.todo}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{cloud?.name === 'gemini' ? 'Clé Gemini' : 'Brancher Gemini (recommandé)'}</CardTitle>
            <CardDescription>Grande capacité, payé à l’usage (environ 0,30 $ par million de jetons lus), sans abonnement. Avec la facturation activée, Google n’utilise pas vos données pour entraîner ses modèles.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>Ouvrez <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline underline-offset-4">aistudio.google.com/apikey</a> avec votre compte Google, puis « Créer une clé API » (Create API key).</li>
              <li>Copiez la clé avec le bouton « Copier » de Google (elle commence par AQ.).</li>
              <li>{canPaste ? 'Collez-la ci-dessous : Aumatly la vérifie et la met en service tout de suite, sans redémarrer.' : <>Ajoutez la ligne <code className="bg-muted rounded px-1">GEMINI_API_KEY=votre-clé</code> aux réglages du serveur (fichier <code className="bg-muted rounded px-1">.env</code>), puis relancez Aumatly.</>}</li>
            </ol>
            {canPaste && <AiKeyForm configured={cloud?.name === 'gemini'} />}
            <p className="text-muted-foreground text-xs">Facultatif : activez la facturation du projet Google associé pour lever les limites du niveau gratuit. Option : Grok (xAI) avec <code className="bg-muted rounded px-1">XAI_API_KEY</code>, utilisé seulement sans clé Gemini. Ne communiquez jamais votre clé, à personne.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
