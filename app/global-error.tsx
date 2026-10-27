'use client';

/** Dernier filet : si la mise en page elle-même plante. Pas de composants ni de styles externes ici. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100dvh', margin: 0, padding: 16, textAlign: 'center', color: 'var(--tx)', background: 'var(--s1)' }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>Aumatly est momentanément indisponible</h1>
          <p style={{ color: 'var(--mu)', maxWidth: 420 }}>Réessayez dans un instant.{error.digest ? ` Référence : ${error.digest}` : ''}</p>
          <button onClick={reset} style={{ marginTop: 16, padding: '8px 16px', borderRadius: 6, border: 0, background: 'var(--s1)', color: '#fff', cursor: 'pointer' }}>Réessayer</button>
        </div>
      </body>
    </html>
  );
}
