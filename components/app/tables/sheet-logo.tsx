import { cn } from '@/lib/utils';

/** Logo d'un tableau : une feuille quadrillée, à la couleur des tableurs dans Fichiers. */
export function SheetLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 50" className={cn('h-12 w-10', className)} aria-hidden focusable="false">
      <path d="M6 1.5h20.5L38.5 13.5V44a4.5 4.5 0 0 1-4.5 4.5H6A4.5 4.5 0 0 1 1.5 44V6A4.5 4.5 0 0 1 6 1.5Z" fill="var(--tactile-green)" fillOpacity="0.14" stroke="var(--tactile-green)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M26.5 1.5v8a4 4 0 0 0 4 4h8" fill="none" stroke="var(--tactile-green)" strokeWidth="2" strokeLinejoin="round" />
      <rect x="9" y="22" width="22" height="18" rx="1.5" fill="none" stroke="var(--tactile-green)" strokeWidth="2" />
      <path d="M9 28h22M9 34h22M17 22v18" fill="none" stroke="var(--tactile-green)" strokeWidth="2" />
    </svg>
  );
}
