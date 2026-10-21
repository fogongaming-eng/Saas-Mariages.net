/**
 * Présentation des intégrations (style de référence d'Aumatly pour les blocs de réglages) :
 * un cadre gris clair qui entoure une carte, un titre, une phrase, puis une ligne par service
 * avec son logo et, à droite, « Connecté » ou « Connecter ».
 */
import * as React from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function Integrations({ title, description, children, className, ...props }: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
} & Omit<React.ComponentProps<'section'>, 'title'>) {
  return (
    <section className={cn('bg-muted flex w-full flex-col rounded-lg border p-1 shadow-lg/2', className)} {...props}>
      <div className="bg-card rounded-md border p-5 sm:p-6">
        <h2 className="text-2xl font-medium tracking-tight">{title}</h2>
        {description && <p className="text-muted-foreground mt-1.5 text-pretty">{description}</p>}
        <div className="mt-6 flex w-full flex-col gap-3 sm:mt-8">{children}</div>
      </div>
    </section>
  );
}

export function IntegrationRow({ icon, title, description, connected, connectedLabel = 'Connecté', connectLabel = 'Connecter', onConnect, href, disabled, className }: {
  icon: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  connected?: boolean;
  connectedLabel?: string;
  connectLabel?: string;
  onConnect?: () => void;
  href?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('bg-card flex min-w-0 items-center gap-3 rounded-lg border px-3 py-3', className)}>
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <h3 className="font-medium">{title}</h3>
        {description && <p className="text-muted-foreground truncate text-xs">{description}</p>}
      </div>
      {connected ? (
        <Badge variant="success" className="ms-auto h-7 min-w-26 justify-center rounded-lg px-3 text-sm"><Check /> {connectedLabel}</Badge>
      ) : href ? (
        <Button asChild className="ms-auto h-7 min-w-26" size="sm" variant="outline" disabled={disabled}>
          <a href={href}>{connectLabel} <ArrowUpRight /></a>
        </Button>
      ) : (
        <Button className="ms-auto h-7 min-w-26" size="sm" variant="outline" onClick={onConnect} disabled={disabled} type="button">
          {connectLabel} <ArrowUpRight />
        </Button>
      )}
    </div>
  );
}
