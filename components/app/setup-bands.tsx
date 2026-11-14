'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useGreetingPlaying } from '@/components/app/greeting-signal';
import { Button } from '@/components/ui/button';
import styles from './setup-bands.module.css';

export type SetupProfile = 'en_cours' | 'pret' | 'applique' | 'ecarte' | 'echec' | null;
type BandState = 'done' | 'active' | 'ready' | 'todo' | 'waiting';

const STATUS: Record<BandState, string> = { done: 'Fait', active: 'En cours', ready: 'À relire', todo: 'À faire', waiting: 'À venir' };
const CELLS = Array.from({ length: 16 }, (_, index) => index);

/** L'état de chaque étape : Google relié, fiche validée, premier e-mail rangé. */
function bandStates(google: boolean, profile: SetupProfile, firstMail: boolean): [BandState, BandState, BandState] {
  const fiche: BandState = !google ? 'waiting'
    : profile === 'applique' ? 'done'
    : profile === 'pret' ? 'ready'
    : profile === 'echec' || profile === 'ecarte' ? 'todo'
    : 'active';
  return [google ? 'done' : 'todo', fiche, firstMail ? 'done' : google ? 'active' : 'waiting'];
}

/**
 * Mise en route d'un espace neuf : trois bandes de cases qui s'allument au fil des étapes, et une seule action à la
 * fois (relier Google, puis relire la fiche) ; le premier e-mail rangé arrive tout seul.
 */
export function SetupBands({ google, profile, firstMail }: { google: boolean; profile: SetupProfile; firstMail: boolean }) {
  const playing = useGreetingPlaying();
  const [shown, setShown] = useState(false);
  // Les bandes s'allument une fois le mot du calendrier écrit : un seul mouvement à la fois.
  useEffect(() => {
    if (playing) return;
    const timer = setTimeout(() => setShown(true), 50);
    return () => clearTimeout(timer);
  }, [playing]);

  const [googleState, ficheState, mailState] = bandStates(google, profile, firstMail);
  const steps = [
    { label: 'Google relié', state: googleState },
    { label: 'Votre fiche validée', state: ficheState },
    { label: 'Premier e-mail rangé', state: mailState },
  ];
  const action = googleState === 'todo'
    ? { sentence: 'Une autorisation pour Gmail, Agenda, Drive, Docs et Sheets.', label: 'Connecter Google', href: '/api/google/start', external: true }
    : ficheState === 'ready'
      ? { sentence: 'Votre fiche est prête : un coup d’œil suffit.', label: 'Voir ma fiche', href: '/dashboard/profil', external: false }
      : ficheState === 'todo'
        ? { sentence: 'Complétez votre fiche : elle sert à répondre en votre nom.', label: 'Compléter ma fiche', href: '/dashboard/profil', external: false }
        : null;
  const sentence = action?.sentence
    ?? (steps.every((step) => step.state === 'done') ? 'Tout est prêt : vos prochaines demandes arriveront ici, avec une réponse préparée.'
      : ficheState === 'active' && mailState === 'active' ? 'Aumatly prépare votre fiche et trie vos premiers e-mails.'
      : ficheState === 'active' ? 'Aumatly prépare votre fiche.'
      : 'Aumatly trie vos premiers e-mails : ils arrivent tout seuls.');

  return (
    <div className="space-y-6">
      <ol aria-label="Votre espace se prépare" data-shown={shown ? '' : undefined} className={`${styles.list} grid gap-5 lg:grid-cols-3`}>
        {steps.map((step) => (
          <li key={step.label} data-state={step.state} className="min-w-0 space-y-2">
            <p className="flex max-w-[269px] items-baseline justify-between gap-3 text-sm">
              <span data-label className="font-medium">{step.label}</span>
              <span className="text-muted-foreground text-xs"><span className="sr-only">, </span>{STATUS[step.state]}</span>
            </p>
            <div aria-hidden className={styles.band}>
              {CELLS.map((index) => <span key={index} className={styles.cell} style={{ '--i': index } as CSSProperties} />)}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm">{sentence}</p>
        {action && (
          <Button asChild className="shrink-0">
            {/* La liaison part chez Google : lien simple, jamais préchargé par Next. */}
            {action.external ? <a href={action.href}>{action.label}</a> : <Link href={action.href}>{action.label}</Link>}
          </Button>
        )}
      </div>
    </div>
  );
}
