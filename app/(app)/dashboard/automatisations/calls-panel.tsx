'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { PhoneIncoming, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import { CopyField } from './copy-field';
import { createDeviceAction, revokeDeviceAction, type DeviceState } from './device-actions';

type Device = { id: number; label: string; lastUsedAt: string | null };

export function CallsPanel({ contactsOn, devices }: { contactsOn: boolean; devices: Device[] }) {
  const [state, action] = useActionState<DeviceState, FormData>(createDeviceAction, {});
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border px-4 py-3">
        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${contactsOn ? 'bg-success' : 'bg-warning'}`} />
        <div className="text-sm">
          <p className="font-medium">{contactsOn ? 'Nom des couples sur l’écran d’appel : actif' : 'Nom des couples sur l’écran d’appel : à activer'}</p>
          <p className="text-muted-foreground">
            {contactsOn
              ? 'Chaque couple avec un numéro est ajouté à vos contacts Google (groupe « Aumatly »). Votre téléphone affiche son nom quand il appelle ; la fiche contact contient le lien vers toute l’offre.'
              : 'Reliez Google avec la case « Contacts » cochée (bloc Connexions ci-dessus). Sur iPhone, vérifiez ensuite Réglages → Contacts → Comptes → Gmail → Contacts activé.'}
          </p>
        </div>
      </div>

      <Button asChild variant="outline"><Link href="/dashboard/appel"><PhoneIncoming /> Qui appelle ? Retrouver un couple par son numéro</Link></Button>

      <div className="space-y-3 border-t pt-5">
        <p className="flex items-center gap-2 text-sm font-medium"><Smartphone className="size-4" /> Application mobile Aumatly (bientôt)</p>
        <p className="text-muted-foreground text-sm">Elle affichera en gris, sous le numéro, « Léa & Thomas · Mariages.net · 14 juin 2027 », sans enregistrer les couples dans vos contacts, et ouvrira la fiche d’appel d’un geste. Chaque téléphone reçoit son propre accès, que vous pouvez retirer à tout moment.</p>
        {devices.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {devices.map((device) => (
              <li key={device.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span><span className="font-medium">{device.label}</span><span className="text-muted-foreground block text-xs">{device.lastUsedAt ? `Utilisé le ${new Date(device.lastUsedAt).toLocaleString('fr-FR')}` : 'Jamais utilisé'}</span></span>
                <form action={revokeDeviceAction}><input type="hidden" name="id" value={device.id} /><Button type="submit" variant="ghost" size="sm"><X /> Retirer</Button></form>
              </li>
            ))}
          </ul>
        )}
        {state.token ? (
          <div className="space-y-2 rounded-xl border p-4">
            <p className="text-sm font-medium">Code d’accès du téléphone : copiez-le maintenant, il ne sera plus affiché.</p>
            <CopyField value={state.token} />
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5"><Label htmlFor="device-label">Nom du téléphone</Label><Input id="device-label" name="label" placeholder="iPhone de Camille" maxLength={100} /></div>
            <SubmitButton variant="outline">Créer un accès</SubmitButton>
          </form>
        )}
        {state.error && <p className="text-destructive text-sm">{state.error}</p>}
      </div>
    </div>
  );
}
