'use client';

import * as React from 'react';

type ToastInput = { message: string; action?: { label: string; onClick: () => void }; durationMs?: number };
type Toast = ToastInput & { id: number };

const ToastContext = React.createContext<{ show: (input: ToastInput) => void } | null>(null);

/** Les messages brefs de l'espace (« Tâche supprimée. » + « Annuler ») : un seul à la fois, en bas, 8 s par défaut. */
export function ToasterProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = React.useState<Toast | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const show = React.useCallback((input: ToastInput) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ ...input, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), input.durationMs ?? 8_000);
  }, []);

  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const value = React.useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex justify-center px-4" aria-live="polite">
        {toast && (
          <div
            key={toast.id}
            role="status"
            className="bg-popover text-popover-foreground animate-in fade-in slide-in-from-bottom-2 pointer-events-auto flex max-w-md items-center gap-4 rounded-xl border px-4 py-3 text-sm shadow-lg duration-200 motion-reduce:animate-none"
          >
            <span className="min-w-0 flex-1">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.onClick();
                  close();
                }}
                className="text-foreground focus-visible:ring-ring shrink-0 rounded font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) throw new Error('useToast doit être utilisé dans ToasterProvider.');
  return context;
}
