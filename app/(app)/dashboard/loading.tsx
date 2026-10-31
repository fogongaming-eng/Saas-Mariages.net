export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={`kpi-${index}`}
            className="h-24 animate-pulse rounded-2xl border"
            style={{ background: 'var(--tactile-l2, #121214)', borderColor: 'var(--tactile-sep, #292929)' }}
          />
        ))}
      </div>

      {/* Dossiers */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={`folder-${index}`}
            className="h-20 animate-pulse rounded-xl"
            style={{ background: 'var(--s2, linear-gradient(135deg, #1a1a1d, #2a2a2e))' }}
          />
        ))}
      </div>

      {/* Kanban */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={`column-${index}`}
            className="space-y-2 rounded-xl border p-2"
            style={{ borderColor: 'var(--tactile-sep, #292929)' }}
          >
            {Array.from({ length: 3 }).map((_, cardIndex) => (
              <div
                key={`card-${index}-${cardIndex}`}
                className="h-16 animate-pulse rounded-lg"
                style={{ background: 'var(--tactile-l2, #121214)' }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
