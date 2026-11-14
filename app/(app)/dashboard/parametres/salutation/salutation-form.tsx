'use client';

import { useId, useState, useTransition } from 'react';
import type { GreetingMode } from '@/lib/greeting/mode';
import { greetingText } from '@/lib/greeting/words';
import { cn } from '@/lib/utils';
import { saveGreetingModeAction } from './actions';

type Status = { tone: 'ok' | 'error'; text: string };

/** Les trois façons dont l'Accueil salue ; un choix est enregistré dès qu'on le coche. */
export function SalutationForm({ current, firstName }: { current: GreetingMode; firstName: string | null }) {
  const id = useId();
  const [selected, setSelected] = useState<GreetingMode>(current);
  const [status, setStatus] = useState<Status | null>(null);
  const [pending, startTransition] = useTransition();
  const options: { value: GreetingMode; title: string; description: string }[] = [
    {
      value: 'calendrier',
      title: 'Le calendrier écrit le mot',
      description: 'À l’ouverture d’Aumatly, les cases écrivent un petit mot (Bonjour, Bienvenue…), puis prennent les couleurs de vos jours.',
    },
    // Espaces insécables dans les guillemets : jamais un « seul en fin de ligne.
    { value: 'texte', title: 'Un texte au-dessus du calendrier', description: `«\u00a0${greetingText('Bonjour', firstName)}\u00a0» en toutes lettres, sans animation.` },
    { value: 'aucune', title: 'Aucune salutation', description: 'Le calendrier seul, sans mot ni texte.' },
  ];

  const choose = (value: GreetingMode) => {
    if (value === selected) return;
    const previous = selected;
    setSelected(value);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await saveGreetingModeAction(value);
        if (!result.ok) throw new Error(result.error);
        setStatus({ tone: 'ok', text: 'Réglage enregistré.' });
      } catch {
        setSelected(previous);
        setStatus({ tone: 'error', text: 'Réglage non enregistré : vérifiez la connexion, puis réessayez.' });
      }
    });
  };

  return (
    <form onSubmit={(event) => event.preventDefault()} className="space-y-3">
      <fieldset className="space-y-3" disabled={pending}>
        <legend className="sr-only">Salutation de l’Accueil</legend>
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'bg-card flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors duration-150',
              'has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2',
              selected === option.value ? 'border-foreground/40' : 'hover:border-foreground/20',
            )}
          >
            <input
              type="radio"
              name="salutation"
              value={option.value}
              checked={selected === option.value}
              onChange={() => choose(option.value)}
              aria-labelledby={`${id}-${option.value}-titre`}
              aria-describedby={`${id}-${option.value}-detail`}
              className="accent-foreground mt-1 size-4 shrink-0 outline-none"
            />
            <span className="min-w-0">
              <span id={`${id}-${option.value}-titre`} className="block text-sm font-medium">{option.title}</span>
              <span id={`${id}-${option.value}-detail`} className="text-muted-foreground mt-0.5 block text-sm">{option.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="status" className={cn('min-h-5 text-sm', status?.tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
        {status?.text}
      </p>
    </form>
  );
}
