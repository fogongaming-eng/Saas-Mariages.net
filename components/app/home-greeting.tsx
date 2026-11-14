'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { EmailActivity, type ActivityGreeting, type CategoryStat } from '@/components/app/email-activity';
import { setGreetingPlaying } from '@/components/app/greeting-signal';
import type { GreetingMode } from '@/lib/greeting/mode';
import { greetingText, greetingWord } from '@/lib/greeting/words';
import type { MailActivity } from '@/lib/mailbox/activity';

const SESSION_KEY = 'aumatly.salutation.session';
const LAST_KEY = 'aumatly.salutation.derniere';
/** Rythme de la salutation, en millisecondes depuis l'arrivée : écriture du mot, couleurs réelles, fin. */
export const GREETING_TIMING = { write: 150, morph: 3500, end: 4700 } as const;

/**
 * Le mot de cette ouverture d'Aumatly, ou rien si l'Accueil a déjà salué dans cet onglet (ou si `greet` est faux).
 * Retient chaque visite, pour « Bon retour ». Stockage du navigateur indisponible : pas de salutation.
 */
function chooseWord(accountNew: boolean, greet: boolean): string | null {
  try {
    const previous = window.localStorage.getItem(LAST_KEY);
    const seen = window.sessionStorage.getItem(SESSION_KEY) !== null;
    const now = new Date();
    window.localStorage.setItem(LAST_KEY, now.toISOString());
    if (!greet || seen) return null;
    window.sessionStorage.setItem(SESSION_KEY, '1');
    const last = previous ? new Date(previous) : null;
    return greetingWord({ now, firstVisit: previous === null, accountNew, lastVisit: last && !Number.isNaN(last.getTime()) ? last : null });
  } catch {
    return null;
  }
}

/**
 * Haut de l'Accueil : le titre (visible en mode « texte », réservé aux lecteurs d'écran sinon) et le calendrier des
 * e-mails, qui écrit le mot de la salutation une fois par ouverture d'Aumatly (mode « calendrier », par défaut).
 */
export function HomeGreeting({ activity, categories, accountNew, mode, firstName, serverWord }: {
  activity: MailActivity;
  categories: CategoryStat[];
  accountNew: boolean;
  mode: GreetingMode;
  firstName: string | null;
  /** Mot choisi par le serveur (titre et mode « texte ») : le même au rendu serveur et dans le navigateur. */
  serverWord: string;
}) {
  // Rendu serveur et premier rendu identiques : en mode calendrier, cases éteintes tant que le navigateur n'a pas décidé.
  const [greeting, setGreeting] = useState<ActivityGreeting | null>(mode === 'calendrier' ? { word: null, phase: 'pre' } : null);
  const [drawn, setDrawn] = useState<string | null>(null);
  const chosen = useRef<string | null | undefined>(undefined);

  // Décidé avant l'affichage quand on arrive par la navigation : pas de seconde salutation, pas de clignotement.
  useLayoutEffect(() => {
    if (chosen.current === undefined) chosen.current = chooseWord(accountNew, mode === 'calendrier');
    const word = chosen.current;
    if (!word) {
      setGreeting(null);
      return;
    }
    setDrawn(word);
    setGreetingPlaying(true);
    const timers = [
      setTimeout(() => setGreeting({ word, phase: 'write' }), GREETING_TIMING.write),
      setTimeout(() => setGreeting({ word, phase: 'morph' }), GREETING_TIMING.morph),
      setTimeout(() => {
        chosen.current = null;
        setGreeting(null);
        setGreetingPlaying(false);
      }, GREETING_TIMING.end),
    ];
    return () => {
      timers.forEach(clearTimeout);
      setGreetingPlaying(false);
    };
  }, [accountNew, mode]);

  const title = mode === 'aucune' ? 'Accueil' : greetingText(drawn ?? serverWord, firstName);
  return (
    <>
      <h1 className={mode === 'texte' ? 'mb-4 text-2xl font-semibold tracking-tight' : 'sr-only'}>{title}</h1>
      <EmailActivity activity={activity} categories={categories} compact greeting={greeting} />
    </>
  );
}
