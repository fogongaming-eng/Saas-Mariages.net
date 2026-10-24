'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Download, Loader2, PhoneIncoming, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/confirm-button';
import { revokeDeviceAction } from './device-actions';

type Device = { id: number; label: string; lastUsedAt: string | null };
type Pairing = { code: string; expiresAt: string; link: string; qrSvg: string };

/** Appels entrants : relier un téléphone Android en scannant un QR code, voir et retirer les téléphones reliés. */
export function CallsPanel({ devices }: { devices: Device[] }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!pairing) return;
    const tick = () => setLeft(Math.max(0, Math.round((Date.parse(pairing.expiresAt) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [pairing]);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/appels/appairage', { method: 'POST' });
      if (!response.ok) throw new Error(String(response.status));
      setPairing(await response.json());
    } catch {
      setError('Le code n’a pas pu être créé. Réessayez.');
    } finally {
      setLoading(false);
    }
  }

  const expired = pairing !== null && left === 0;

  return (
    <div className="space-y-5">
      {devices.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {devices.map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-3">
                <Smartphone className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{device.label}</span>
                  <span className="text-muted-foreground block text-xs">{device.lastUsedAt ? `Actif le ${new Date(device.lastUsedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Relié, en attente du premier appel'}</span>
                </span>
              </span>
              <form action={revokeDeviceAction}>
                <input type="hidden" name="id" value={device.id} />
                <ConfirmButton label="Retirer" confirmLabel="Confirmer" icon={<X />} />
              </form>
            </li>
          ))}
        </ul>
      )}

      {pairing && !expired ? (
        <div className="grid gap-5 rounded-xl border p-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-center">
          <div className="mx-auto size-44 rounded-lg bg-white p-2 [&_svg]:size-full" role="img" aria-label="QR code d’appairage" dangerouslySetInnerHTML={{ __html: pairing.qrSvg }} />
          <div className="space-y-3 text-sm">
            <p className="font-medium">Sur votre téléphone Android :</p>
            <ol className="text-muted-foreground list-decimal space-y-1.5 pl-5">
              <li>Ouvrez l’appareil photo et visez ce QR code, puis touchez le lien.</li>
              <li>Installez l’application Aumatly si ce n’est pas déjà fait.</li>
              <li>Activez les autorisations proposées : c’est prêt.</li>
            </ol>
            <p className="text-muted-foreground">Ou saisissez ce code dans l’application : <code className="bg-muted rounded px-2 py-1 text-base font-semibold tracking-widest text-foreground">{pairing.code}</code></p>
            <p className="text-muted-foreground text-xs">Valable encore {Math.floor(left / 60)} min {String(left % 60).padStart(2, '0')} s, pour un seul téléphone.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="button" onClick={start} disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : <Smartphone />} {devices.length ? 'Relier un autre téléphone' : 'Relier mon téléphone Android'}
          </Button>
          <Button asChild variant="outline"><a href="/android/aumatly.apk" download><Download /> Télécharger l’application</a></Button>
          {expired && <span className="text-muted-foreground text-xs">Le code a expiré : créez-en un nouveau.</span>}
        </div>
      )}
      {error && <p className="text-destructive text-sm">{error}</p>}

      <div className="text-muted-foreground flex flex-col gap-2 border-t pt-4 text-xs sm:flex-row sm:items-center sm:justify-between">
        <span>Android 10 ou plus récent. Sur iPhone, Apple ne permet pas d’afficher ces informations sur l’écran d’appel.</span>
        <Link href="/dashboard/appel" className="text-primary inline-flex items-center gap-1 font-medium hover:underline"><PhoneIncoming className="size-3.5" /> Qui appelle ? Chercher un numéro</Link>
      </div>
    </div>
  );
}
