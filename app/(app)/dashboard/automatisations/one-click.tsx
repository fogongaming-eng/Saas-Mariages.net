'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandIcon } from '@/components/brand-icon';
import { startTelegramAction, telegramStatusAction } from './destination-actions';

/** Telegram : ouvre le bot Aumatly, attend le « Démarrer » du prestataire, puis confirme. */
export function TelegramOneClick({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'waiting' | 'done' | 'expired'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function start() {
    setError(null);
    const popup = window.open('about:blank', '_blank');
    const result = await startTelegramAction();
    if (!result.url || !result.id) { popup?.close(); setError(result.error ?? 'Réessayez.'); return; }
    setUrl(result.url);
    if (popup) popup.location.href = result.url; else window.location.href = result.url;
    setState('waiting');
    const id = result.id;
    timer.current = setInterval(async () => {
      const status = await telegramStatusAction(id);
      if (status === 'attente') return;
      if (timer.current) clearInterval(timer.current);
      setState(status === 'relie' ? 'done' : 'expired');
      if (status === 'relie') { router.refresh(); setTimeout(onBack, 2000); }
    }, 2000);
  }

  return (
    <div className="space-y-5 rounded-2xl border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind="telegram" />
        <div>
          <h3 className="text-lg font-semibold">Connecter Telegram</h3>
          <p className="text-muted-foreground text-sm">Vos demandes et relances arrivent dans Telegram, envoyées par Aumatly. Gratuit.</p>
        </div>
      </div>
      {state === 'idle' && <Button onClick={start}><ExternalLink /> Ouvrir Telegram et relier</Button>}
      {state === 'waiting' && (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2 font-medium"><Loader2 className="size-4 animate-spin" /> Dans Telegram, touchez « Démarrer » dans la discussion avec Aumatly.</p>
          {url && <p className="text-muted-foreground">Telegram ne s’est pas ouvert ? <a href={url} target="_blank" rel="noreferrer" className="text-primary underline">Ouvrir le lien</a></p>}
        </div>
      )}
      {state === 'done' && <p className="text-success text-sm font-medium">Telegram est relié : un message de confirmation vient d’arriver.</p>}
      {state === 'expired' && <p className="text-sm">Le lien a expiré. <button type="button" className="text-primary underline" onClick={() => setState('idle')}>Recommencer</button></p>}
      {error && <p className="text-destructive text-sm">{error}</p>}
    </div>
  );
}

/** Discord : page de Discord pour choisir le serveur, Aumatly crée ensuite ses salons. */
export function DiscordOneClick({ onBack }: { onBack: () => void }) {
  return (
    <div className="space-y-5 rounded-2xl border p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"><ChevronLeft className="size-4" /> Retour</button>
      <div className="flex items-center gap-3">
        <BrandIcon kind="discord" />
        <div>
          <h3 className="text-lg font-semibold">Connecter Discord</h3>
          <p className="text-muted-foreground text-sm">Choisissez votre serveur : Aumatly crée une catégorie avec les salons demandes, relances, devis et rapports.</p>
        </div>
      </div>
      <Button asChild><a href="/api/discord/start"><ExternalLink /> Choisir mon serveur Discord</a></Button>
      <p className="text-muted-foreground text-xs">Il faut être administrateur du serveur. Les messages arrivent au nom d’Aumatly, chacun dans le bon salon.</p>
    </div>
  );
}
