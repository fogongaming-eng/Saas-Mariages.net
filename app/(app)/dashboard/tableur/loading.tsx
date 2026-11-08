/** Affiché dès le clic, le temps que le tableur (ou la liste des tableaux) arrive du serveur. */
export default function Loading() {
  return (
    <div aria-busy="true" role="status" aria-label="Ouverture du tableur…">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="bg-muted h-7 w-48 animate-pulse rounded motion-reduce:animate-none" />
          <div className="bg-muted mt-2 h-4 w-72 max-w-full animate-pulse rounded motion-reduce:animate-none" />
        </div>
        <div className="bg-muted h-9 w-40 shrink-0 animate-pulse rounded-lg motion-reduce:animate-none" />
      </div>
      <div className="bg-card overflow-hidden rounded-xl border">
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className="border-border-subtle flex h-9 border-b last:border-b-0">
            <div className="bg-muted/40 m-2 w-full animate-pulse rounded motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
