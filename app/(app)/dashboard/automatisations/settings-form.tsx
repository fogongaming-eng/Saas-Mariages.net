'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { SubmitButton } from '@/components/submit-button';
import { saveAutomationsAction } from '../actions';

export function AutomationSettings({ autoDraft, autoReply, autoFollowUp, days, followUpAllowed, canEdit, emailReady, autoSendAllowed }: {
  autoDraft: boolean; autoReply: boolean; autoFollowUp: boolean; days: number[]; followUpAllowed: boolean; canEdit: boolean; emailReady: boolean;
  /** L'agent de rédaction est-il autorisé à envoyer sans validation (profil de fonctionnement) ? */
  autoSendAllowed: boolean;
}) {
  const [state, action] = useActionState(saveAutomationsAction, {});
  return (
    <form action={action} className="space-y-6">
      <label className="flex items-start justify-between gap-6">
        <span><span className="font-medium">Brouillon automatique à chaque nouvelle demande</span><span className="text-muted-foreground mt-1 block text-sm">L’IA prépare une réponse dès l’arrivée de la demande. Vous la relisez avant l’envoi.</span></span>
        <Switch name="autoDraft" defaultChecked={autoDraft} disabled={!canEdit} />
      </label>
      <label className="flex items-start justify-between gap-6 border-t pt-6">
        <span>
          <span className="font-medium">Envoyer aussi la première réponse automatiquement</span>
          <span className="text-muted-foreground mt-1 block text-sm">Par e-mail, au couple, dès l’arrivée de la demande — uniquement quand l’IA est sûre d’elle (adresse connue, date libre, rien à vérifier). Dans les autres cas, le brouillon attend votre relecture.</span>
          {!emailReady && <span className="text-muted-foreground mt-2 block text-xs">L’envoi d’e-mails doit être configuré sur le serveur (Brevo, gratuit) pour activer cette option.</span>}
          {emailReady && !autoSendAllowed && <span className="text-muted-foreground mt-2 block text-xs">Pendant la phase de lancement, vous validez chaque réponse rédigée par l’IA avant son envoi. Cette option s’ouvrira ensuite.</span>}
        </span>
        <Switch name="autoReply" defaultChecked={autoReply && emailReady && autoSendAllowed} disabled={!canEdit || !emailReady || !autoSendAllowed} />
      </label>
      <label className="flex items-start justify-between gap-6 border-t pt-6">
        <span>
          <span className="font-medium">Envoyer les relances automatiquement</span>
          <span className="text-muted-foreground mt-1 block text-sm">Sans réponse du couple, la relance part seule aux délais ci-dessous, et s’arrête dès qu’il répond ou que la demande est clôturée.</span>
          {!followUpAllowed && <span className="text-accent-foreground bg-accent mt-2 inline-block rounded-md px-2 py-1 text-xs">Disponible avec Essentiel et Pro — <Link href="/dashboard/abonnement" className="underline">voir les forfaits</Link></span>}
          {followUpAllowed && !emailReady && <span className="text-muted-foreground mt-2 block text-xs">L’envoi d’e-mails doit être configuré sur le serveur (Brevo, gratuit) pour activer cette option.</span>}
          {followUpAllowed && emailReady && !autoSendAllowed && <span className="text-muted-foreground mt-2 block text-xs">Seules les relances écrites à partir de vos modèles partent seules ; celles rédigées par l’IA attendent votre validation.</span>}
        </span>
        <Switch name="autoFollowUp" defaultChecked={autoFollowUp && followUpAllowed} disabled={!canEdit || !followUpAllowed || !emailReady} />
      </label>
      <div className="border-t pt-6">
        <p className="font-medium">Délais de relance</p>
        <p className="text-muted-foreground mt-1 text-sm">Nombre de jours sans réponse avant chaque relance (laisser vide pour moins de relances).</p>
        <div className="mt-3 grid max-w-md grid-cols-3 gap-3">
          {[0, 1, 2].map((index) => (
            <label key={index} className="text-muted-foreground space-y-1.5 text-xs">Relance {index + 1}
              <Input name={`day${index + 1}`} type="number" min={1} max={60} defaultValue={days[index] ?? ''} disabled={!canEdit} />
            </label>
          ))}
        </div>
      </div>
      {state.error && <p className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p className="text-success text-sm">{state.success}</p>}
      <SubmitButton disabled={!canEdit}>Enregistrer</SubmitButton>
    </form>
  );
}
