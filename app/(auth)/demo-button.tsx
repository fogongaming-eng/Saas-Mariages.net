import { Sparkles } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { startDemo } from './demo-action';

// Accès direct au compte de démonstration (désactivé en production sauf SEED_DEMO=1).
export default function DemoButton() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') {
    return null;
  }

  return (
    <form action={startDemo}>
      <SubmitButton variant="outline" size="lg" className="w-full" pendingLabel="Ouverture de la démo…"><Sparkles /> Essayer sans compte</SubmitButton>
    </form>
  );
}
