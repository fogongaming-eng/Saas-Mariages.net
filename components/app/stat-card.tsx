/** Chiffre clé : surface neutre, libellé atténué, valeur en grand ; aucun dégradé ni couleur d'accent. */
export function StatCard({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="bg-card min-w-0 rounded-xl border p-4">
      <p className="text-muted-foreground truncate text-sm">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="text-muted-foreground mt-1 text-xs">{hint}</p>}
    </div>
  );
}
