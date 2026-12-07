'use client';

import { useEffect } from 'react';

/**
 * Portail unifié (docs/ARCHITECTURE_MIGRATION_AUMATLY.md) : la page a migré dans l'interface OpenWebUI d'Aumatly.
 * Rechargement complet vers son adresse dans le portail : la porte d'entrée sert l'interface, avec la même session.
 * (Un `redirect()` serveur n'irait pas : après la connexion, Next.js rend la page de destination dans la réponse
 * même, sans repasser par la porte.)
 */
export function VersPortail({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <p className="text-muted-foreground p-8 text-sm" role="status">
      Ouverture de l’accueil…
    </p>
  );
}
