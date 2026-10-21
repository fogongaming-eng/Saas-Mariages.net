/**
 * Intégrations — style de référence d'Aumatly (composant fourni par le fondateur, traduit et branché) :
 * cadre gris clair autour d'une carte, titre, phrase, une ligne par service avec son logo et,
 * à droite, « Connecté » en vert ou « Connecter ↗ ».
 */
import * as React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function Integrations({ title, description, children, className, ...props }: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
} & Omit<React.ComponentProps<'section'>, 'title'>) {
  return (
    <section className={cn('mx-auto flex w-full max-w-md flex-col rounded-lg border bg-muted p-1 shadow-lg/2', className)} {...props}>
      <div className="rounded-md border bg-card p-4 sm:p-6">
        <h2 className="font-medium text-2xl tracking-tight">{title}</h2>
        {description && <p className="mt-1.5 text-pretty text-muted-foreground">{description}</p>}
        <div className="mx-auto mt-6 flex w-full flex-col gap-3 sm:mt-8">{children}</div>
      </div>
    </section>
  );
}

export function IntegrationRow({ icon, title, connected, connectedLabel = 'Connecté', connectLabel = 'Connecter', onConnect, href, disabled, action, className }: {
  icon: React.ReactNode;
  title: React.ReactNode;
  connected?: boolean;
  connectedLabel?: string;
  connectLabel?: string;
  onConnect?: () => void;
  href?: string;
  disabled?: boolean;
  /** Élément ajouté à droite (ex. menu « ⋯ » d'une connexion active). */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-3', className)}>
      {icon}
      <h3 className="min-w-0 truncate font-medium">{title}</h3>
      {connected ? (
        <Badge className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg border-transparent bg-emerald-600/10 px-3 text-emerald-600 text-sm">
          {connectedLabel}
        </Badge>
      ) : href ? (
        <Button asChild className="ms-auto h-7 min-w-20 sm:min-w-26" size="sm" variant="outline">
          <a href={href} aria-disabled={disabled}>{connectLabel} <ArrowUpRight /></a>
        </Button>
      ) : (
        <Button className="ms-auto h-7 min-w-20 sm:min-w-26" size="sm" variant="outline" onClick={onConnect} disabled={disabled} type="button">
          {connectLabel} <ArrowUpRight />
        </Button>
      )}
      {action}
    </div>
  );
}
