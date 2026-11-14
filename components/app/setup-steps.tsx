import Link from 'next/link';
import { CheckCircle2, Circle, CircleDot, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type SetupProfile = 'en_cours' | 'pret' | 'applique' | 'ecarte' | 'echec' | null;
type StepState = 'done' | 'active' | 'ready' | 'todo' | 'waiting';

const STATUS: Record<StepState, string> = { done: 'Fait', active: 'En cours', ready: 'À relire', todo: 'À faire', waiting: 'À venir' };

/** L'état de chaque étape : Google relié, fiche validée, premier e-mail rangé. */
function stepStates(google: boolean, profile: SetupProfile, firstMail: boolean): [StepState, StepState, StepState] {
  const fiche: StepState = !google ? 'waiting'
    : profile === 'applique' ? 'done'
    : profile === 'pret' ? 'ready'
    : profile === 'echec' || profile === 'ecarte' ? 'todo'
    : 'active';
  return [google ? 'done' : 'todo', fiche, firstMail ? 'done' : google ? 'active' : 'waiting'];
}

function StateIcon({ state }: { state: StepState }) {
  const className = 'mt-0.5 size-4 shrink-0';
  if (state === 'done') return <CheckCircle2 className={cn(className, 'text-success')} aria-hidden />;
  if (state === 'active') return <Loader2 className={cn(className, 'text-muted-foreground animate-spin motion-reduce:animate-none')} aria-hidden />;
  if (state === 'ready') return <CircleDot className={cn(className, 'text-warning')} aria-hidden />;
  return <Circle className={cn(className, 'text-muted-foreground', state === 'waiting' && 'opacity-50')} aria-hidden />;
}

/**
 * Mise en route d'un espace neuf : trois étapes qui disent leur état en clair, et une seule action à la fois (relier
 * Google, puis relire la fiche) ; le premier e-mail rangé arrive tout seul.
 */
export function SetupSteps({ google, profile, firstMail }: { google: boolean; profile: SetupProfile; firstMail: boolean }) {
  const [googleState, ficheState, mailState] = stepStates(google, profile, firstMail);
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
    <div className="space-y-5">
      <ol aria-label="Votre espace se prépare" className="grid gap-4 lg:grid-cols-3">
        {steps.map((step) => (
          <li key={step.label} data-state={step.state} className="flex items-start gap-3">
            <StateIcon state={step.state} />
            <p className="min-w-0 text-sm">
              <span data-label className={cn('block font-medium', step.state === 'waiting' && 'text-muted-foreground')}>{step.label}</span>
              <span className="text-muted-foreground block text-xs"><span className="sr-only">, </span>{STATUS[step.state]}</span>
            </p>
          </li>
        ))}
      </ol>
      <div className="flex flex-col items-start gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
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
