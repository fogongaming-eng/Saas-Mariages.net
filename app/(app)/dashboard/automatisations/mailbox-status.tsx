import { CheckCircle2, Clock, Mail, RefreshCw, TriangleAlert } from 'lucide-react';
import { MailboxRefreshButton } from '@/components/app/mailbox-refresh-button';
import { Integrations } from '@/components/ui/integrations';
import { Badge } from '@/components/ui/badge';
import { LABELS } from '@/lib/mailbox/triage-labels';

type Sync = {
  email: string;
  status: 'en_cours' | 'operationnelle' | 'a_reconnecter' | 'erreur';
  lastSyncAt: string | null;
  lastError: string | null;
  initialScanMode: 'recent' | 'all';
  initialScanPhase: 'listing' | 'processing' | 'complete';
};

const STATUS = {
  en_cours: { label: 'Premier tri en cours', variant: 'muted' as const, icon: Clock },
  operationnelle: { label: 'Opérationnel', variant: 'success' as const, icon: CheckCircle2 },
  a_reconnecter: { label: 'À reconnecter', variant: 'warning' as const, icon: RefreshCw },
  erreur: { label: 'Erreur, nouvel essai automatique', variant: 'warning' as const, icon: TriangleAlert },
};

const since = (iso: string | null) => {
  if (!iso) return 'jamais';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return minutes < 1 ? 'à l’instant' : minutes < 60 ? `il y a ${minutes} min` : `il y a ${Math.round(minutes / 60)} h`;
};

const latestSync = (syncs: Sync[]) => syncs.map((sync) => sync.lastSyncAt).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;

/** État du tri Gmail : vrai statut lu en base (dernier passage, erreurs), compteurs par libellé. */
export function MailboxStatus({ syncs, counts }: { syncs: Sync[]; counts: Record<string, number> }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <Integrations className="max-w-none" title="Tri de votre boîte Gmail" description="Aumatly lit vos nouveaux e-mails, pose un libellé « Aumatly/… » et crée les demandes. Rien n’est envoyé, archivé ni supprimé.">
      <div className="space-y-3">
        {syncs.length > 0 && <MailboxRefreshButton lastSyncAt={latestSync(syncs)} />}
        {syncs.map((sync) => {
          const fullScan = sync.status === 'operationnelle' && sync.initialScanMode === 'all' && sync.initialScanPhase !== 'complete';
          const meta = fullScan
            ? { label: 'Historique en cours', variant: 'muted' as const, icon: Clock }
            : STATUS[sync.status];
          return (
            <div key={sync.email} className="flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-3">
              <Mail className="text-muted-foreground size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-medium">{sync.email}</h3>
                <p className="text-muted-foreground truncate text-xs">
                  {fullScan ? 'Aumatly analyse l’Inbox par lots reprenables.' : sync.status === 'a_reconnecter' ? 'Google a retiré l’accès : reconnectez Google ci-dessus.' : sync.status === 'erreur' && sync.lastError ? sync.lastError : `Dernier passage ${since(sync.lastSyncAt)}`}
                </p>
              </div>
              <Badge variant={meta.variant} className="shrink-0"><meta.icon /> {meta.label}</Badge>
            </div>
          );
        })}
        <div className="rounded-lg border bg-card p-3 text-sm sm:p-4">
          <p className="mb-2 font-medium">{total} e-mail{total > 1 ? 's' : ''} trié{total > 1 ? 's' : ''}</p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {Object.entries(LABELS).map(([category, label]) => (
              <li key={category} className="text-muted-foreground flex justify-between gap-3"><span className="truncate">{label}</span><span className="text-foreground tabular-nums">{counts[category] ?? 0}</span></li>
            ))}
          </ul>
        </div>
      </div>
    </Integrations>
  );
}
