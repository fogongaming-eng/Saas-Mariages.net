'use client';

import { useState } from 'react';
import { CalendarDays, Check, ChevronDown, Inbox, Loader2, RefreshCw, Send, Sheet, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandIcon } from '@/components/brand-icon';
import { GoogleLogo } from '@/components/google-logo';
import { ConfirmButton } from '@/components/confirm-button';
import { GOOGLE_SERVICES, SERVICE_KEYS, type GoogleService } from '@/lib/google/services';
import { removeDestinationAction } from './destination-actions';
import { pollGmailNowAction } from './google-actions';

export type GoogleAccount = {
  id: number;
  email: string;
  services: GoogleService[];
  reconnectHref: string | null;
  checkedAt: string | null;
  sheetUrl: string | null;
  docUrl: string | null;
};

const ICONS: Record<GoogleService, typeof Inbox> = { gmail: Inbox, gmailSend: Send, calendar: CalendarDays, sheets: Sheet, docs: Sheet };

/** Compte Google : un seul bouton pour tout relier ; ensuite, une ligne claire de ce qui tourne. */
export function GoogleCard({ accounts, ready, canEdit, verified = false }: { accounts: GoogleAccount[]; ready: boolean; canEdit: boolean; verified?: boolean }) {
  const [custom, setCustom] = useState(false);
  const [checked, setChecked] = useState<GoogleService[]>([...SERVICE_KEYS]);
  const [polling, setPolling] = useState<string | null>(null);
  const toggle = (service: GoogleService) => setChecked((current) => (current.includes(service) ? current.filter((item) => item !== service) : [...current, service]));

  if (!ready) {
    return (
      <p className="bg-warning/10 rounded-xl px-4 py-3 text-sm">
        {process.env.NODE_ENV === 'production'
          ? 'La liaison Google est momentanément indisponible. Réessayez un peu plus tard ou écrivez-nous.'
          : <>Liaison Google non configurée : renseignez <code className="bg-muted rounded px-1">GOOGLE_CLIENT_ID</code> et <code className="bg-muted rounded px-1">GOOGLE_CLIENT_SECRET</code> dans .env (voir DEVELOPPEMENT.md).</>}
      </p>
    );
  }

  if (accounts.length > 0) {
    return (
      <ul className="space-y-3">
        {accounts.map((account) => (
          <li key={account.id} className="rounded-xl border p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <BrandIcon kind="google" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{account.email}</p>
                  {account.reconnectHref
                    ? <p className="text-warning text-xs font-medium">Google a retiré l’accès (mot de passe changé, accès révoqué…) : reliez à nouveau le compte.</p>
                    : <p className="text-muted-foreground text-xs">Relié · {account.checkedAt ? `boîte vérifiée ${new Date(account.checkedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'première vérification en cours'}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {account.reconnectHref
                  ? <Button asChild size="sm"><a href={account.reconnectHref}><RefreshCw /> Relier à nouveau</a></Button>
                  : account.services.includes('gmail') && (
                    <form action={async (formData) => { setPolling(String(account.id)); try { await pollGmailNowAction(formData); } finally { setPolling(null); } }}>
                      <input type="hidden" name="id" value={account.id} />
                      <Button type="submit" variant="outline" size="sm" disabled={polling !== null}>{polling === String(account.id) ? <Loader2 className="animate-spin" /> : <RefreshCw />} Vérifier maintenant</Button>
                    </form>
                  )}
                {canEdit && (
                  <form action={removeDestinationAction}>
                    <input type="hidden" name="id" value={account.id} />
                    <ConfirmButton label="Délier" confirmLabel="Confirmer : délier" icon={<Trash2 />} />
                  </form>
                )}
              </div>
            </div>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {SERVICE_KEYS.map((service) => {
                const on = account.services.includes(service);
                const Icon = ICONS[service];
                return (
                  <li key={service} className={`flex items-center gap-2 text-xs ${on ? '' : 'text-muted-foreground line-through'}`}>
                    {on ? <Check className="text-success size-3.5 shrink-0" /> : <Icon className="size-3.5 shrink-0" />}
                    {GOOGLE_SERVICES[service].label}
                    {service === 'sheets' && on && account.sheetUrl && <a href={account.sheetUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">ouvrir</a>}
                    {service === 'docs' && on && account.docUrl && <a href={account.docUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">ouvrir</a>}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <form action="/api/google/start" method="get" className="space-y-5">
      <ul className="grid gap-3 sm:grid-cols-2">
        {SERVICE_KEYS.filter((service) => service !== 'docs').map((service) => {
          const Icon = ICONS[service];
          return (
            <li key={service} className="flex gap-3">
              <span className="bg-primary/10 text-primary inline-flex size-8 shrink-0 items-center justify-center rounded-lg"><Icon className="size-4" /></span>
              <span><span className="block text-sm font-medium">{GOOGLE_SERVICES[service].label}</span><span className="text-muted-foreground block text-xs leading-relaxed">{GOOGLE_SERVICES[service].detail}</span></span>
            </li>
          );
        })}
      </ul>

      {custom ? (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Choisir ce qu’Aumatly peut faire</legend>
          {SERVICE_KEYS.map((service) => (
            <label key={service} className="hover:bg-muted flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors">
              <input type="checkbox" name="services" value={service} checked={checked.includes(service)} onChange={() => toggle(service)} className="accent-primary mt-1 size-4" />
              <span><span className="block text-sm font-medium">{GOOGLE_SERVICES[service].label}</span><span className="text-muted-foreground block text-xs">{GOOGLE_SERVICES[service].detail}</span></span>
            </label>
          ))}
        </fieldset>
      ) : SERVICE_KEYS.map((service) => <input key={service} type="hidden" name="services" value={service} />)}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" variant="outline" disabled={checked.length === 0} className="gap-3"><GoogleLogo /> Lier mon compte Google</Button>
        {!custom && <button type="button" onClick={() => setCustom(true)} className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"><ChevronDown className="size-4" /> Personnaliser</button>}
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">Vous choisissez votre compte sur la page de Google, vous acceptez, et c’est tout : rien à copier ni à régler. Vous pouvez délier le compte à tout moment.{!verified && ' Pendant la phase pilote, Google peut afficher « application non validée » : cliquez sur « Paramètres avancés » puis « Accéder à Aumatly ».'}</p>
    </form>
  );
}
