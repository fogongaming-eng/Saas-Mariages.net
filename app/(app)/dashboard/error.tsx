'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, RotateCcw } from 'lucide-react';
import { TactileButton } from '@/components/ui/tactile-button';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      className="flex min-h-[60dvh] flex-col items-center justify-center px-4 text-center"
      style={{
        background: 'var(--tactile-l1, #0a0a0a)',
        color: 'var(--tactile-soft, #f5f5f5)',
        border: '1px solid var(--tactile-sep, #292929)',
        borderRadius: 'var(--tactile-radius, 12px)',
        padding: '2rem',
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          background: 'rgba(255, 176, 32, 0.12)',
          border: '1px solid rgba(255, 176, 32, 0.4)',
          marginBottom: '1rem',
        }}
      >
        <AlertTriangle size={28} style={{ color: 'var(--or)' }} />
      </div>
      <p style={{ color: 'var(--tactile-dim, #a1a1aa)', fontSize: 13, fontWeight: 500, margin: 0 }}>
        Un souci de notre côté
      </p>
      <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0.5rem 0 0' }}>Cette page n’a pas pu s’afficher</h1>
      <p style={{ color: 'var(--tactile-dim, #a1a1aa)', marginTop: '0.75rem', maxWidth: 420 }}>
        Rien n’est perdu : réessayez dans un instant. Si cela continue, écrivez-nous en donnant la référence ci-dessous.
      </p>
      {error.digest && (
        <p style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--tactile-dim, #a1a1aa)', marginTop: '0.75rem' }}>
          Référence : {error.digest}
        </p>
      )}
      <div style={{ marginTop: '2rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.5rem' }}>
        <TactileButton onClick={reset} variant="primary" size="md">
          <RotateCcw size={16} /> Réessayer
        </TactileButton>
      </div>

      <button
        type="button"
        onClick={() => setShowDetails((value) => !value)}
        style={{
          marginTop: '1.5rem',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          background: 'transparent',
          border: 'none',
          color: 'var(--tactile-dim, #a1a1aa)',
          cursor: 'pointer',
          fontSize: 12,
        }}
      >
        <ChevronDown size={14} style={{ transform: showDetails ? 'rotate(180deg)' : 'none', transition: 'transform 160ms' }} />
        Détails techniques
      </button>
      {showDetails && (
        <pre
          style={{
            marginTop: '0.75rem',
            maxWidth: 640,
            width: '100%',
            overflow: 'auto',
            textAlign: 'left',
            fontSize: 11,
            padding: '0.75rem',
            borderRadius: 8,
            background: 'var(--tactile-l2, #121214)',
            border: '1px solid var(--tactile-sep, #292929)',
            color: 'var(--tactile-soft, #f5f5f5)',
          }}
        >
          {error.message}
          {error.stack ? `\n\n${error.stack}` : ''}
        </pre>
      )}
    </div>
  );
}
