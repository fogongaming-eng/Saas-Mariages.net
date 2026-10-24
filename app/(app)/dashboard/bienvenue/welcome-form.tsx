'use client';

import { useActionState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { welcomeProfileAction } from './actions';

export function WelcomeProfileForm({ trade, city, offers }: { trade: string; city: string; offers: string }) {
  const [state, action] = useActionState(welcomeProfileAction, {});
  return (
    <form action={action} className="space-y-4 text-left">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="trade">Votre métier</Label><Input id="trade" name="trade" defaultValue={trade} placeholder="Photographe de mariage" required autoFocus maxLength={100} /></div>
        <div className="space-y-1.5"><Label htmlFor="city">Votre ville</Label><Input id="city" name="city" defaultValue={city} placeholder="Lyon" maxLength={100} /></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="offers">Vos offres en quelques lignes</Label>
        <Textarea id="offers" name="offers" rows={4} defaultValue={offers} placeholder={'Formule Essentielle : cérémonie et couple, 6 h, à partir de 1 600 €\nFormule Signature : journée complète, à partir de 2 400 €'} maxLength={5000} />
        <p className="text-muted-foreground text-xs">L’IA ne cite que ce que vous écrivez ici. Vous pourrez tout compléter plus tard.</p>
      </div>
      {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
      <SubmitButton size="lg" className="w-full">Continuer <ArrowRight /></SubmitButton>
    </form>
  );
}
