import type { Metadata } from 'next';
import { randomUUID } from 'node:crypto';
import { ExternalLink, KeyRound, Network, Workflow } from 'lucide-react';
import { PaperclipTaskForm } from '@/components/app/paperclip-task-form';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireAdmin } from '@/lib/admin/guard';
import { listPaperclipAgents, listPaperclipIssues, paperclipConfig, PaperclipError, verifyPaperclip } from '@/lib/paperclip/client';
import { agentsToken } from '@/lib/agents/auth';

export const metadata: Metadata = { title: 'Paperclip' };
export const dynamic = 'force-dynamic';


/** Ce que l'équipe d'agents lit d'Aumatly : uniquement des agrégats, avec le jeton que seul le fondateur détient. */
function SignalsCard() {
  const ready = Boolean(agentsToken());
  const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return (
    <Card className="mb-4 min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" /> Signaux réels pour l’équipe d’agents</CardTitle>
        <CardDescription>Le Décisionnaire et l’équipe produit décident à partir de l’usage réel : demandes, délais de réponse, comptes Google à reconnecter, erreurs du tri, retours des prestataires. Agrégats seulement : aucun nom de couple, aucun contenu Gmail.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={ready ? 'success' : 'warning'}>{ready ? 'Jeton configuré' : 'Jeton absent'}</Badge>
          <code className="bg-muted min-w-0 rounded px-1.5 py-0.5 text-xs break-all">GET {base}/api/agents/signaux</code>
        </div>
        {ready ? (
          <p className="text-muted-foreground">Dans Paperclip → Aumatly → projet « Produit Aumatly » → variables : <code className="bg-muted rounded px-1">AUMATLY_URL</code> = {base} et le secret <code className="bg-muted rounded px-1">AUMATLY_AGENTS_TOKEN</code> = la valeur de <code className="bg-muted rounded px-1">AGENTS_API_TOKEN</code>.</p>
        ) : (
          <p className="text-muted-foreground">Ajoutez <code className="bg-muted rounded px-1">AGENTS_API_TOKEN</code> (32 caractères au moins, par exemple <code className="bg-muted rounded px-1">openssl rand -hex 32</code>) dans le fichier .env d’Aumatly, redémarrez, puis donnez la même valeur à Paperclip. Sans lui, l’accès reste fermé et les agents le signalent au lieu d’inventer des chiffres.</p>
        )}
        <p className="text-muted-foreground">Installer ou réinstaller l’équipe d’agents dans Paperclip : <code className="bg-muted rounded px-1">npm run agents:paperclip</code> (voir docs/AGENTS-PAPERCLIP.md).</p>
      </CardContent>
    </Card>
  );
}

export default async function PaperclipPage() {
  await requireAdmin();
  const config = paperclipConfig();
  if (!config) {
    return (
      <>
        <PageHeader title="Paperclip" description="Plan de contrôle des agents de développement." />
        <SignalsCard />
        <Card>
          <CardHeader><CardTitle>Connexion requise</CardTitle><CardDescription>Aucune tâche ni aucun agent ne sera annoncé avant une vérification réelle de Paperclip.</CardDescription></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>Configurez une instance Paperclip privée et renseignez `PAPERCLIP_API_URL`, `PAPERCLIP_API_KEY` (clé Board `pcp_board_…`) et `PAPERCLIP_COMPANY_ID` côté serveur, puis redémarrez Aumatly.</p>
            <Button asChild variant="outline"><a href="https://docs.paperclip.ing/guides/getting-started/five-minute-path/" target="_blank" rel="noreferrer"><ExternalLink /> Guide Paperclip</a></Button>
          </CardContent>
        </Card>
      </>
    );
  }

  let company: { id: string; name: string } | null = null;
  let agents: Awaited<ReturnType<typeof listPaperclipAgents>> = [];
  let issues: Awaited<ReturnType<typeof listPaperclipIssues>> = [];
  let error: string | null = null;
  try {
    company = await verifyPaperclip(config);
    [agents, issues] = await Promise.all([listPaperclipAgents(config), listPaperclipIssues(config)]);
  } catch (cause) {
    error = cause instanceof PaperclipError ? cause.message : 'Paperclip n’a pas confirmé la lecture de son état.';
  }

  return (
    <>
      <PageHeader title="Paperclip" description="Agents et tâches lus depuis l’API Paperclip configurée." />
      <SignalsCard />
      {error ? <p role="alert" className="mb-4 rounded-md border border-warning/30 bg-warning/10 px-4 py-3 text-sm">{error}</p> : (
        <div className="mb-4 flex flex-wrap items-center gap-2"><Badge variant="success">API vérifiée</Badge><span className="text-sm">{company?.name}</span><Button asChild size="sm" variant="outline"><a href={config.baseUrl} target="_blank" rel="noreferrer"><ExternalLink /> Ouvrir Paperclip</a></Button></div>
      )}
      {!error && <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader><CardTitle>Créer une tâche</CardTitle><CardDescription>Paperclip conserve les sous-tâches, blocages, assignations et l’historique des exécutions.</CardDescription></CardHeader>
          <CardContent><PaperclipTaskForm issues={issues} agents={agents} idempotencyKey={randomUUID()} paperclipUrl={config.baseUrl} /></CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader><CardTitle className="flex items-center gap-2"><Network className="size-4" /> Agents ({agents.length})</CardTitle><CardDescription>État renvoyé par Paperclip; aucune configuration d’agent n’est inventée ici.</CardDescription></CardHeader>
          <CardContent className="px-0">
            {agents.length ? <ul className="divide-y">{agents.map((agent) => <li key={agent.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{agent.name}</p><p className="text-muted-foreground truncate text-xs">{agent.title ?? 'Agent'} · {agent.id}</p></div><Badge variant={agent.status === 'active' || agent.status === 'ready' ? 'success' : 'muted'}>{agent.status ?? 'État indisponible'}</Badge></li>)}</ul> : <p className="text-muted-foreground px-6 py-5 text-sm">Paperclip n’a renvoyé aucun agent actif.</p>}
          </CardContent>
        </Card>
      </div>}
      {!error && <Card className="mt-4">
        <CardHeader><CardTitle className="flex items-center gap-2"><Workflow className="size-4" /> Tâches ({issues.length})</CardTitle><CardDescription>Issues lues directement dans l’entreprise Paperclip.</CardDescription></CardHeader>
        <CardContent className="px-0">
          {issues.length ? <ul className="divide-y">{issues.map((issue) => <li key={issue.id} className="flex flex-wrap items-center gap-2 px-6 py-3"><span className="min-w-0 flex-1 break-words text-sm">{issue.identifier && <span className="text-muted-foreground mr-2">{issue.identifier}</span>}{issue.title}</span>{issue.parentId && <Badge variant="muted">Sous-tâche</Badge>}<Badge variant={issue.status === 'done' ? 'success' : issue.status === 'blocked' ? 'warning' : 'muted'}>{issue.status}</Badge></li>)}</ul> : <p className="text-muted-foreground px-6 py-5 text-sm">Paperclip n’a renvoyé aucune tâche.</p>}
        </CardContent>
      </Card>}
    </>
  );
}
