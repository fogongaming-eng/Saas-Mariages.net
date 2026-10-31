import { Sidebar } from '@/components/app/sidebar';
import { requireTeam } from '@/lib/team';
import { db } from '@/lib/db/drizzle';
import { destinations, leads } from '@/lib/db/schema';
import { and, eq } from 'drizzle-orm';
import { isOAuthGoogle } from '@/lib/google/destination';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, team } = await requireTeam();
  const signedRows = await db
    .select({ signedAmount: leads.signedAmount })
    .from(leads)
    .where(and(eq(leads.teamId, team.id), eq(leads.status, 'gagne')));
  const signedRevenue = signedRows.reduce((sum, row) => sum + (row.signedAmount ?? 0), 0);
  const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

  // Initiales dérivées de l'identité réelle (nom ou e-mail), jamais d'une valeur codée en dur.
  const source = (user.name ?? user.email ?? '').trim();
  let initials = '';
  if (user.name) {
    initials = user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  } else if (user.email) {
    const local = user.email.split('@')[0] ?? '';
    const parts = local.split(/[._-]+/).filter(Boolean);
    initials = parts.length > 1
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : local.slice(0, 2).toUpperCase();
  }
  if (!initials) initials = source.slice(0, 2).toUpperCase() || 'A';

  // Statut Google réel : connecté seulement si une destination Google OAuth avec jeton existe.
  const googleRows = await db
    .select({ config: destinations.config, enabled: destinations.enabled })
    .from(destinations)
    .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const googleConnected = googleRows.some((row) => {
    const config = (row.config ?? {}) as { refreshTokenEnc?: string | null };
    return isOAuthGoogle('google', row.config as any) && Boolean(config.refreshTokenEnc);
  });

  return (
    <div className="refonte-shell">
      <header className="refonte-header">
        <span style={{ color: 'var(--mu)', fontSize: 12 }}>⌘K Rechercher couple, devis, date…</span>
        <span style={{ marginLeft: 'auto', color: googleConnected ? 'var(--tx)' : 'var(--mu)', fontSize: 12 }}>
          {googleConnected ? '●' : '○'}
        </span>
        <span style={{ color: 'var(--tx)', fontSize: 13, fontWeight: 600 }}>{money.format(signedRevenue)} Signés</span>
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            background: 'var(--s2)',
            color: 'var(--tx)',
            display: 'grid',
            placeItems: 'center',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {initials}
        </span>
      </header>
      <Sidebar />
      <main className="refonte-main">{children}</main>
    </div>
  );
}
