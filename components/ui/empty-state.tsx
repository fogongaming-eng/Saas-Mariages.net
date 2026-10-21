import type { LucideIcon } from 'lucide-react';

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-14 text-center">
      <span className="bg-secondary text-primary mb-4 flex size-12 items-center justify-center rounded-full"><Icon className="size-5" /></span>
      <p className="font-display text-lg">{title}</p>
      {children && <div className="text-muted-foreground mt-1.5 max-w-sm text-sm">{children}</div>}
    </div>
  );
}
