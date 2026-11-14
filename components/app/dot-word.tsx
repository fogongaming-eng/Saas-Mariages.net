import type { CSSProperties } from 'react';
import { wordPixels } from '@/lib/greeting/dot-font';
import styles from './dot-word.module.css';

/**
 * Un mot écrit par des cases, comme le calendrier de l'Accueil : sept lignes, une colonne éteinte de chaque côté. Les
 * cases du mot s'allument colonne après colonne, puis brillent doucement (fixes en mouvement réduit).
 */
export function DotWord({ word, label }: { word: string; label: string }) {
  const { width, cells } = wordPixels(word);
  const on = new Set(cells.map(([column, row]) => `${column},${row}`));
  return (
    <div role="img" aria-label={label} className={styles.word}>
      {Array.from({ length: (width + 2) * 7 }, (_, index) => {
        const x = Math.floor(index / 7) - 1;
        const y = index % 7;
        const lit = on.has(`${x},${y}`);
        return (
          <span
            key={index}
            className={styles.cell}
            data-on={lit ? '' : undefined}
            data-x={lit ? x : undefined}
            data-y={lit ? y : undefined}
            style={lit ? ({ '--wc': x } as CSSProperties) : undefined}
          />
        );
      })}
    </div>
  );
}

/** Chargement d'une page de l'espace : une vague de cases au centre de la zone de contenu, annoncée aux lecteurs d'écran. */
export function DotLoader() {
  return (
    <div role="status" aria-label="Chargement" className={styles.loader}>
      <div aria-hidden className={`bg-card rounded-xl border ${styles.wave}`}>
        {Array.from({ length: 21 }, (_, index) => (
          <span key={index} style={{ '--d': (index % 7) + Math.floor(index / 7) } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}
