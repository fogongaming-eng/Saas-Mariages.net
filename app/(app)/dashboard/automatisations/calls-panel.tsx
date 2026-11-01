'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { revokeDeviceAction } from './device-actions';

type Device = { id: number; label: string; lastUsedAt: string | null };
type Pairing = { code: string; expiresAt: string; link: string; qrSvg: string };

const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });

/**
 * Appels entrants : relier un téléphone Android en scannant un QR code, voir et retirer les téléphones reliés.
 * `reachable` est faux tant qu'Aumatly n'a pas d'adresse https : le téléphone ne pourrait pas le joindre.
 */
export function CallsPanel({ devices, reachable, server }: { devices: Device[]; reachable: boolean; server: string }) {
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
                <Smartphone className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{device.label}</span>
                  <span className="text-muted-foreground block text-xs">{device.lastUsedAt ? `Actif le ${when.format(new Date(device.lastUsedAt))}` : 'Relié, en attente du premier appel'}</span>
                </span>
              </span>
              <form action={revokeDeviceAction}>
                <input type="hidden" name="id" value={device.id} />
                <Button type="submit" size="sm" variant="outline" aria-label={`Retirer ${device.label}`}><X /> Retirer</Button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {!reachable ? (
        <p className="bg-muted rounded-lg px-4 py-3 text-sm">
          Le téléphone se relie à Aumatly par une adresse sécurisée (https). Aumatly tourne pour l’instant à l’adresse <strong>{server}</strong>, que votre téléphone ne peut pas joindre : l’identification des appels sera disponible dès qu’Aumatly sera en ligne.
        </p>
      ) : pairing && !expired ? (
        <div className="grid gap-5 rounded-xl border p-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-center">
          <div className="mx-auto size-44 overflow-hidden rounded-lg [&_svg]:size-full" role="img" aria-label="QR code d’appairage" dangerouslySetInnerHTML={{ __html: pairing.qrSvg }} />
          <div className="space-y-3 text-sm">
            <p className="font-medium">Sur votre téléphone Android :</p>
            <ol className="text-muted-foreground list-decimal space-y-1.5 pl-5">
              <li>Ouvrez l’appareil photo, visez ce QR code, puis touchez le lien.</li>
              <li>Installez l’application Aumatly si ce n’est pas déjà fait.</li>
              <li>Activez les autorisations proposées : c’est prêt.</li>
            </ol>
            <p className="text-muted-foreground">Ou saisissez ce code dans l’application : <code className="bg-muted text-foreground rounded px-2 py-1 text-base font-semibold tracking-widest">{pairing.code}</code></p>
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
      {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
      <p className="text-muted-foreground border-t pt-4 text-xs">Android 10 ou plus récent. L’application ne lit ni vos contacts, ni votre journal d’appels, ni vos SMS. Sur iPhone, Apple ne permet pas d’afficher ces informations sur l’écran d’appel.</p>
    </div>
  );
}
