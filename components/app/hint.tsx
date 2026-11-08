'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';

// Indices fermés pendant cette visite : sert quand le navigateur refuse le stockage (navigation privée).
const closedThisVisit = new Set<string>();
const storageKey = (id: string) => `aumatly.indice.${id}`;

function wasClosed(id: string) {
  if (closedThisVisit.has(id)) return true;
  try {
    return window.localStorage.getItem(storageKey(id)) !== null;
  } catch {
    return false;
  }
}

/**
 * Indice discret, montré au moment où il sert, une seule fois par navigateur.
 * Rien au rendu serveur : il n'apparaît qu'après montage, pour ne jamais créer d'écart à l'hydratation.
 */
export function Hint({
  id,
  title,
  children,
  action,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  action?: { label: string; href: string };
}) {
  const [visible, setVisible] = useState(false);
  const titleId = useId();

  useEffect(() => {
    setVisible(!wasClosed(id));
  }, [id]);

  if (!visible) return null;

  const close = () => {
    closedThisVisit.add(id);
    setVisible(false);
    try {
      window.localStorage.setItem(storageKey(id), new Date().toISOString());
    } catch {
      // Stockage refusé : l'indice reste fermé pendant la visite.
    }
  };

  return (
    <div
      role="note"
      aria-labelledby={titleId}
      className="bg-card animate-in fade-in slide-in-from-top-1 flex items-start gap-3 rounded-xl border p-4 duration-200 motion-reduce:animate-none"
    >
      <Lightbulb aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p id={titleId} className="text-sm font-medium">
          {title}
        </p>
        <p className="text-muted-foreground mt-1 text-sm">{children}</p>
        {action && (
          <Link
            href={action.href}
            className="text-foreground focus-visible:ring-ring mt-2.5 inline-flex rounded text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
          >
            {action.label}
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Fermer l’indice"
        className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring -mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
