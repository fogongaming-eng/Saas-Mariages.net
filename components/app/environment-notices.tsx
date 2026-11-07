'use client';

import * as React from 'react';
import { MonitorSmartphone } from 'lucide-react';

/** Navigateurs intégrés aux éditeurs de code (VS Code, Cursor…) : Google y refuse souvent la connexion. */
export function isEditorBrowser(userAgent: string): boolean {
  return /\b(Code|Cursor|Windsurf|VSCodium)\/\d/.test(userAgent);
}

/**
 * Aumatly ouvert dans le navigateur d'un éditeur de code : on le dit tout de suite, avant que la liaison Google
 * n'échoue sans explication.
 */
export function EditorBrowserNotice() {
  const [inEditor, setInEditor] = React.useState(false);
  React.useEffect(() => setInEditor(isEditorBrowser(navigator.userAgent)), []);
  if (!inEditor) return null;
  return (
    <div role="note" className="bg-warning/10 mb-6 flex items-start gap-3 rounded-lg px-4 py-3 text-sm">
      <MonitorSmartphone className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        Aumatly est ouvert dans le navigateur d’un éditeur de code : Google y refuse la connexion. Ouvrez{' '}
        <span className="font-medium break-all">{typeof window === 'undefined' ? '' : window.location.origin}</span>{' '}
        dans Firefox, Chrome ou Safari.
      </p>
    </div>
  );
}
