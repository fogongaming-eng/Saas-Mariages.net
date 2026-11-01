'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { Bold, Download, ExternalLink, Heading1, Heading2, Italic, Printer, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import { DocumentAiPanel, type LeadOption } from '@/components/app/document-ai-panel';
import { saveGoogleDocumentAction, type GoogleDocumentActionState } from '@/app/(app)/dashboard/documents/actions';

type GoogleDocument = { destinationId: number; email: string; title: string; url: string; content: string };

function Feedback({ state }: { state: GoogleDocumentActionState }) {
  if (state.error) return <p className="text-destructive text-sm" role="alert">{state.error}</p>;
  if (state.success) return <p className="text-success text-sm" role="status">{state.success}</p>;
  return null;
}

export function GoogleDocumentEditor({ document, leads, aiReady }: {
  document: GoogleDocument;
  leads: LeadOption[];
  aiReady: boolean;
}) {
  const [content, setContent] = useState(document.content);
  const [fontFamily, setFontFamily] = useState('inherit');
  const [fontSize, setFontSize] = useState('16px');
  const [saveState, saveAction] = useActionState(saveGoogleDocumentAction, {});
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerText !== content) {
      editorRef.current.innerText = content;
    }
  }, [content]);

  const execCommand = (command: string, value?: string) => {
    globalThis.document.execCommand(command, false, value);
    editorRef.current?.focus();
    setContent(editorRef.current?.innerText ?? '');
  };

  const downloadPdf = () => {
    const html = `<html><head><title>${document.title}</title></head><body style="font-family:${fontFamily};font-size:${fontSize}">${editorRef.current?.innerHTML ?? ''}</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = globalThis.document.createElement('a');
    link.href = url;
    link.download = `${document.title}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4 border-b pb-8 last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{document.title}</h2>
          <p className="text-muted-foreground text-sm">{document.email}</p>
        </div>
        <Button asChild size="sm" variant="outline"><a href={document.url} target="_blank" rel="noreferrer"><ExternalLink /> Ouvrir dans Google Docs</a></Button>
      </div>

      <form action={saveAction} className="space-y-3">
        <input type="hidden" name="destinationId" value={document.destinationId} />
        <div className="space-y-1.5">
          <Label htmlFor={`google-doc-${document.destinationId}`}>Contenu du document</Label>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
            <select value={fontFamily} onChange={(event) => { setFontFamily(event.target.value); execCommand('fontName', event.target.value); }} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Police">
              <option value="inherit">Police</option>
              <option value="Arial">Arial</option>
              <option value="Times New Roman">Times</option>
              <option value="Courier New">Courier</option>
            </select>
            <select value={fontSize} onChange={(event) => { setFontSize(event.target.value); execCommand('fontSize', '3'); }} className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Taille">
              <option value="14px">Petit</option>
              <option value="16px">Normal</option>
              <option value="20px">Grand</option>
              <option value="24px">Titre</option>
            </select>
            <Button type="button" size="sm" variant="outline" onClick={() => execCommand('bold')} aria-label="Gras"><Bold className="size-4" /> Gras</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => execCommand('italic')} aria-label="Italique"><Italic className="size-4" /> Italique</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => execCommand('formatBlock', 'h1')} aria-label="Titre 1"><Heading1 className="size-4" /> Titre 1</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => execCommand('formatBlock', 'h2')} aria-label="Titre 2"><Heading2 className="size-4" /> Titre 2</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => window.print()} aria-label="Imprimer"><Printer className="size-4" /> Imprimer</Button>
            <Button type="button" size="sm" variant="outline" onClick={downloadPdf} aria-label="Télécharger PDF"><Download className="size-4" /> Télécharger PDF</Button>
          </div>
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => setContent(editorRef.current?.innerText ?? '')}
            className="min-h-80 rounded-lg border p-3 text-sm leading-relaxed"
            style={{ fontFamily, fontSize }}
          />
          <input type="hidden" name="content" value={content} />
          <p className="text-muted-foreground text-xs">L’enregistrement remplace le texte du document Google. Ouvrez-le dans Google Docs pour conserver ou modifier sa mise en forme.</p>
        </div>
        <Feedback state={saveState} />
        <SubmitButton><Save /> Enregistrer dans Google Docs</SubmitButton>
      </form>

      <DocumentAiPanel
        target={{ kind: 'destination', id: document.destinationId }}
        content={content}
        leads={leads}
        aiReady={aiReady}
        onInsert={(text, mode) => setContent((current) => mode === 'replace' ? text : `${current.trimEnd()}${current.trim() ? '\n\n' : ''}${text}`)}
      />
    </section>
  );
}