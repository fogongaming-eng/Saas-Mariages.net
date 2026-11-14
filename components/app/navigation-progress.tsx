'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import styles from './navigation-progress.module.css';

const DELAY_MS = 400;
const GIVE_UP_MS = 12_000;

/**
 * Chargement entre deux pages de l'espace : la page affichée reste en place (rien ne clignote) ; si la suivante tarde
 * plus de 400 ms, une fine barre de progression court en haut de l'écran, jusqu'à son arrivée. Suit les liens de
 * l'espace cliqués.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? '';
  const current = useRef({ pathname, search });
  current.current = { pathname, search };
  const [pending, setPending] = useState(false);
  const [visible, setVisible] = useState(false);

  // La nouvelle page est arrivée.
  useEffect(() => { setPending(false); }, [pathname, search]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || !url.pathname.startsWith('/dashboard')) return;
      if (url.pathname === current.current.pathname && url.search.replace(/^\?/, '') === current.current.search) return;
      setPending(true);
    };
    // Phase de capture : vue avant tout gestionnaire qui arrêterait le clic.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const show = setTimeout(() => setVisible(true), DELAY_MS);
    // Une navigation annulée ne laisse pas la barre affichée.
    const giveUp = setTimeout(() => setPending(false), GIVE_UP_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
    };
  }, [pending]);

  if (!visible) return null;
  return (
    <div role="status" aria-label="Chargement" className={styles.track}>
      <div className={styles.bar} />
    </div>
  );
}
