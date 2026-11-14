'use client';

import { useSyncExternalStore } from 'react';

// Pendant que l'Accueil salue (le calendrier écrit le mot), les fenêtres qui s'ouvriraient d'elles-mêmes attendent la
// fin : la salutation n'est jamais cachée derrière elles.
let playing = false;
const listeners = new Set<() => void>();

export function setGreetingPlaying(value: boolean) {
  if (playing === value) return;
  playing = value;
  for (const listener of listeners) listener();
}

export const isGreetingPlaying = () => playing;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Vrai pendant la salutation de l'Accueil ; faux au rendu serveur. */
export function useGreetingPlaying(): boolean {
  return useSyncExternalStore(subscribe, isGreetingPlaying, () => false);
}
