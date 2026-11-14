/**
 * Intégrations (composant fourni par le fondateur, traduit et branché, puis aligné sur les Paramètres le 14 nov.) :
 * une section titrée à 16 px, une phrase, une ligne par service avec son logo et, à droite, « Connecté » (badge d'état
 * commun) ou « Connecter ↗ ».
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
  const id = React.useId();
  return (
    <section aria-labelledby={id} className={cn('w-full max-w-3xl', className)} {...props}>
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      {description && <p className="text-muted-foreground mt-0.5 text-pretty text-sm">{description}</p>}
      <div className="mt-3 flex w-full flex-col gap-2">{children}</div>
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
        <Badge variant="success" className="ms-auto h-7 min-w-20 sm:min-w-26 justify-center rounded-lg px-3 text-sm">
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
