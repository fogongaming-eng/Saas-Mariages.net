/** Affiché dès le clic, le temps que la page des tableaux (ou le tableau ouvert) arrive du serveur. */
export default function Loading() {
  return (
    <div aria-busy="true" role="status" aria-label="Chargement des tableaux…">
      <div className="bg-muted mb-3 h-7 w-40 animate-pulse rounded" />
      <div className="bg-muted mb-8 h-4 w-full max-w-xl animate-pulse rounded" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="bg-card space-y-3 rounded-2xl border p-3">
            <div className="bg-muted/60 h-24 animate-pulse rounded-xl" />
            <div className="bg-muted h-3.5 w-3/4 animate-pulse rounded" />
            <div className="bg-muted h-3 w-1/2 animate-pulse rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
