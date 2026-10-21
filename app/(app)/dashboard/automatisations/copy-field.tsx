'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="bg-muted flex items-center gap-2 rounded-xl border p-2 pl-4">
      <code className="min-w-0 flex-1 truncate text-sm">{value}</code>
      <Button size="sm" variant="outline" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
        {copied ? <><Check /> Copié</> : <><Copy /> Copier</>}
      </Button>
    </div>
  );
}
