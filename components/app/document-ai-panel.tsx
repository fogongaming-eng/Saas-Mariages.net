'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, Check, Copy, Loader2, RefreshCcw, Replace, Sparkles, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DOCUMENT_PRESETS, presetMode, type PresetKey } from '@/lib/documents/presets';
import { cn } from '@/lib/utils';

export type LeadOption = { id: number; coupleName: string; weddingDate: string | null };
export type DocumentTarget = { kind: 'destination'; id: number } | { kind: 'drive'; id: string };

type Phase =
  | { kind: 'idle' }
  | { kind: 'writing' }
  | { kind: 'done'; checks: string[]; mode: 'append' | 'replace' }
  | { kind: 'error'; message: string };

/**
 * Rédaction par l'IA, comme dans un assistant de conversation : un modèle en un clic (ou la suite du document), le texte
 * s'écrit sous les yeux du prestataire, puis il l'insère (ou le remplace) après relecture. Aucun long texte à écrire.
 */
export function DocumentAiPanel({ target, content, leads, aiReady, onInsert }: {
  target: DocumentTarget;
  content: string;
  leads: LeadOption[];
  aiReady: boolean;
  onInsert: (text: string, mode: 'append' | 'replace') => void;
}) {
  const [preset, setPreset] = useState<PresetKey>(content.trim() ? 'continuer' : 'devis');
  const [instructions, setInstructions] = useState('');
  const [leadId, setLeadId] = useState<number | null>(leads[0]?.id ?? null);
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const current = DOCUMENT_PRESETS.find((item) => item.key === preset)!;
  const empty = !content.trim();
  const blockedByContent = current.needsContent && empty;

  const write = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setText('');
    setCopied(false);
    setPhase({ kind: 'writing' });
    try {
      const response = await fetch('/api/documents/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target, preset, instructions: instructions.trim() || undefined, leadId: current.usesLead ? leadId : null, content, requestKey: crypto.randomUUID() }),
        signal: abort.signal,
      });
      if (!response.body) throw new Error('flux absent');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      let finished = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        let newline = pending.indexOf('\n');
        while (newline >= 0) {
          const line = pending.slice(0, newline).trim();
          pending = pending.slice(newline + 1);
          newline = pending.indexOf('\n');
          if (!line) continue;
          const event = JSON.parse(line) as { type: 'text'; text: string } | { type: 'done'; text: string; checks: string[]; mode: 'append' | 'replace' } | { type: 'error'; message: string };
          if (event.type === 'text') setText((previous) => previous + event.text);
          else if (event.type === 'done') { finished = true; setText(event.text); setPhase({ kind: 'done', checks: event.checks, mode: event.mode }); }
          else { finished = true; setPhase({ kind: 'error', message: event.message }); }
        }
      }
      if (!finished) setPhase({ kind: 'error', message: 'La rédaction s’est arrêtée avant la fin. Réessayez.' });
    } catch {
      setPhase(abort.signal.aborted ? { kind: 'idle' } : { kind: 'error', message: 'Connexion interrompue pendant la rédaction. Réessayez.' });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  };

  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setPhase({ kind: 'idle' });
  };

  const insert = (mode: 'append' | 'replace') => {
    onInsert(text, mode);
    setText('');
    setPhase({ kind: 'idle' });
  };

  const writing = phase.kind === 'writing';
  const mode = phase.kind === 'done' ? phase.mode : presetMode(preset, content);

  return (
    <section aria-labelledby={`ia-document-titre-${target.kind}-${target.id}`} className="space-y-4 rounded-xl border p-4">
      <div>
        <h3 id={`ia-document-titre-${target.kind}-${target.id}`} className="flex items-center gap-2 font-medium"><Sparkles className="text-primary size-4" aria-hidden /> Rédiger avec l’IA</h3>
        <p className="text-muted-foreground mt-1 text-sm">Choisissez un modèle : l’IA part de votre document, de vos tarifs et de la demande choisie. Le texte s’écrit sous vos yeux ; rien n’est ajouté sans votre clic.</p>
      </div>

      <div role="radiogroup" aria-label="Modèle de rédaction" className="flex flex-wrap gap-2">
        {DOCUMENT_PRESETS.map((item) => {
          const disabled = writing || (item.needsContent && empty);
          return (
            <button
              key={item.key}
              type="button"
              role="radio"
              aria-checked={preset === item.key}
              disabled={disabled}
              title={item.needsContent && empty ? 'Écrivez d’abord quelques lignes dans le document.' : item.hint}
              onClick={() => setPreset(item.key)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40',
                preset === item.key ? 'border-primary bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <p className="text-muted-foreground text-xs">{current.hint}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        {current.usesLead && leads.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor={`ia-demande-${target.id}`}>Pour la demande</Label>
            <select
              id={`ia-demande-${target.id}`}
              value={leadId ?? ''}
              onChange={(event) => setLeadId(event.target.value ? Number(event.target.value) : null)}
              disabled={writing}
              className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
            >
              <option value="">Aucune en particulier</option>
              {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.coupleName}{lead.weddingDate ? ` · ${lead.weddingDate}` : ''}</option>)}
            </select>
          </div>
        )}
        <div className={cn('space-y-1.5', !(current.usesLead && leads.length > 0) && 'sm:col-span-2')}>
          <Label htmlFor={`ia-precisions-${target.id}`}>{preset === 'libre' ? 'Ce que vous voulez' : 'Précisions (facultatif)'}</Label>
          <Input
            id={`ia-precisions-${target.id}`}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={1500}
            disabled={writing}
            placeholder={preset === 'libre' ? 'Ex. : un mot de remerciement après le mariage' : 'Ex. : ton plus formel, rappeler l’acompte de 30 %'}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {writing ? (
          <Button type="button" variant="outline" onClick={stop}><Square /> Arrêter</Button>
        ) : (
          <Button type="button" onClick={() => void write()} disabled={!aiReady || blockedByContent || (preset === 'libre' && !instructions.trim())}>
            <Sparkles /> {phase.kind === 'done' ? 'Rédiger à nouveau' : 'Rédiger'}
          </Button>
        )}
        {!aiReady && <p className="text-muted-foreground text-xs">IA indisponible sur ce serveur : configurez Ollama, vLLM ou Claude.</p>}
      </div>

      {(writing || text || phase.kind === 'error') && (
        <div className="space-y-3">
          {(writing || text) && (
            <div
              aria-live="polite"
              aria-busy={writing}
              aria-label="Texte rédigé par l’IA"
              className="bg-muted/30 max-h-[50dvh] min-h-24 overflow-y-auto rounded-lg border p-3 text-sm leading-relaxed whitespace-pre-wrap break-words"
            >
              {text}
              {writing && <span className="bg-primary ml-0.5 inline-block h-4 w-1.5 animate-pulse align-text-bottom" aria-hidden />}
              {writing && !text && <span className="text-muted-foreground inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden /> L’IA lit votre document…</span>}
            </div>
          )}
          {phase.kind === 'error' && <p role="alert" className="text-destructive flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {phase.message}</p>}
          {phase.kind === 'done' && phase.checks.length > 0 && (
            <div role="alert" className="bg-warning/10 space-y-1 rounded-lg px-3 py-2 text-sm">
              <p className="font-medium">À vérifier avant de l’utiliser :</p>
              <ul className="list-disc space-y-0.5 pl-5">{phase.checks.map((check) => <li key={check}>{check}</li>)}</ul>
            </div>
          )}
          {phase.kind === 'done' && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => insert(mode)}>
                {mode === 'replace' ? <><Replace /> Remplacer le document</> : <><ArrowDownToLine /> Ajouter à la fin du document</>}
              </Button>
              <Button type="button" variant="outline" onClick={() => insert(mode === 'replace' ? 'append' : 'replace')}>
                {mode === 'replace' ? 'Ajouter à la fin plutôt' : 'Remplacer le document plutôt'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => undefined); }}>
                {copied ? <><Check /> Copié</> : <><Copy /> Copier</>}
              </Button>
              <Button type="button" variant="ghost" onClick={() => { setText(''); setPhase({ kind: 'idle' }); }}><RefreshCcw /> Effacer</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
