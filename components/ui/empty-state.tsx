import type { LucideIcon } from 'lucide-react';

/** État vide : une icône immobile, un titre court, une phrase, une action. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-border-subtle flex flex-col items-center justify-center rounded-xl border px-6 py-14 text-center">
      <Icon aria-hidden className="text-muted-foreground mb-4 size-6" strokeWidth={1.5} />
      <p className="text-base font-medium">{title}</p>
      {children && <div className="text-muted-foreground mt-1.5 max-w-sm text-sm">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
