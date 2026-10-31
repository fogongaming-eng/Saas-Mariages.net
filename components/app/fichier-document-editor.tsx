'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Bold,
  Download,
  Heading1,
  Heading2,
  Italic,
  Printer,
  Save,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  saveFichierDocumentAction,
  generateFichierDocumentDraftAction,
} from '@/app/(app)/dashboard/fichiers/actions';

export function FichierDocumentEditor({
  documentId,
  title,
  content,
}: {
  documentId: string;
  title: string;
  content: string;
}) {
  const [value, setValue] = useState(content);
  const [fontFamily, setFontFamily] = useState('inherit');
  const [fontSize, setFontSize] = useState('16px');
  const [directives, setDirectives] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const requestKeyRef = useRef(crypto.randomUUID());

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerText !== value) {
      editorRef.current.innerText = value;
    }
  }, [value]);

  const execCommand = (command: string, val?: string) => {
    document.execCommand(command, false, val);
    editorRef.current?.focus();
    setValue(editorRef.current?.innerText ?? '');
  };

  const downloadPdf = () => {
    const html = `<html><head><title>${title}</title></head><body style="font-family:${fontFamily};font-size:${fontSize}">${editorRef.current?.innerHTML ?? ''}</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setStatus(null);
    const result = await saveFichierDocumentAction(documentId, value);
    setStatus(result.error ?? result.success ?? null);
    setIsSaving(false);
  };

  const handleGenerate = async () => {
    if (!directives.trim()) return;
    setIsGenerating(true);
    setStatus(null);
    const result = await generateFichierDocumentDraftAction(
      documentId,
      directives,
      requestKeyRef.current,
    );
    requestKeyRef.current = crypto.randomUUID();
    if (result.suggestion) {
      setValue((current) => {
        const trimmed = current.trimEnd();
        return `${trimmed}${trimmed ? '\n\n' : ''}${result.suggestion}`;
      });
    }
    setStatus(result.error ?? result.success ?? null);
    setIsGenerating(false);
  };

  return (
    <section className="max-w-3xl mx-auto space-y-6 p-4">
      {/* Toolbar */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-card p-2">
        <select
          className="rounded-sm border border-border bg-background px-2 py-1 text-sm"
          value={fontFamily}
          onChange={(e) => setFontFamily(e.target.value)}
          aria-label="Police"
        >
          <option value="inherit">Police par défaut</option>
          <option value="Georgia, serif">Georgia</option>
          <option value="Arial, sans-serif">Arial</option>
        </select>

        <select
          className="rounded-sm border border-border bg-background px-2 py-1 text-sm"
          value={fontSize}
          onChange={(e) => setFontSize(e.target.value)}
          aria-label="Taille"
        >
          <option value="14px">14</option>
          <option value="16px">16</option>
          <option value="18px">18</option>
          <option value="20px">20</option>
        </select>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => execCommand('bold')}
        >
          <Bold className="size-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => execCommand('italic')}
        >
          <Italic className="size-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => execCommand('formatBlock', 'h1')}
        >
          <Heading1 className="size-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => execCommand('formatBlock', 'h2')}
        >
          <Heading2 className="size-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => window.print()}
        >
          <Printer className="size-4" /> Imprimer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={downloadPdf}
        >
          <Download className="size-4" /> PDF
        </Button>
      </div>

      {/* Editor */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={() => setValue(editorRef.current?.innerText ?? '')}
        className="min-h-[20rem] rounded-2xl border border-border bg-background p-4 text-sm leading-relaxed tracking-wide"
        style={{ fontFamily, fontSize }}
      />

      {/* Save actions */}
      <div className="flex items-center gap-4">
        <Button onClick={handleSave} disabled={isSaving}>
          <Save className="size-4" />{' '}
          {isSaving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
        {status && (
          <p className="text-sm text-muted-foreground">{status}</p>
        )}
      </div>

      {/* AI directives */}
      <div className="space-y-2 border-t pt-4">
        <Label htmlFor="directives">Directives IA</Label>
        <Textarea
          id="directives"
          value={directives}
          onChange={(e) => setDirectives(e.target.value)}
          rows={4}
          placeholder="Ex. : rédige un compte rendu…"
        />
        <Button
          variant="outline"
          onClick={handleGenerate}
          disabled={isGenerating || !directives.trim()}
        >
          <Sparkles className="size-4" />{' '}
          {isGenerating ? 'Génération…' : 'Générer / enrichir'}
        </Button>
      </div>
    </section>
  );
}
