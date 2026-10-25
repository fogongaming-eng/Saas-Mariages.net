'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Action irréversible en deux temps, sans fenêtre surgissante : un premier clic arme le bouton
 * (« Confirmer : … »), un second l'exécute. Il se désarme seul au bout de 5 secondes.
 */
export function ConfirmButton({ label, confirmLabel, icon, size = 'sm', ariaLabel }: { label: string; confirmLabel: string; icon?: React.ReactNode; size?: 'sm' | 'default'; ariaLabel?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [armed]);
  return armed
    ? <Button type="submit" variant="destructive" size={size}>{icon}{confirmLabel}</Button>
    : <Button type="button" variant="ghost" size={size} aria-label={ariaLabel ?? (label || undefined)} onClick={() => setArmed(true)}>{icon}{label}</Button>;
}
