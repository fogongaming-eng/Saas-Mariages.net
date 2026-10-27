'use client';

import { useState } from 'react';
import { Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { saveFichierSheetAction } from '@/app/(app)/dashboard/fichiers/actions';

function normalize(values: string[][]): string[][] {
  if (!values.length) return [['']];
  const width = Math.max(1, ...values.map((row) => row.length));
  return values.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ''));
}

export function FichierSpreadsheetEditor({ documentId, title, sheetName, values }: { documentId: string; title: string; sheetName: string; values: string[][] }) {
  const [grid, setGrid] = useState<string[][]>(normalize(values));
  const [status, setStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');

  const updateCell = (rowIndex: number, columnIndex: number, value: string) => {
    setGrid((current) => current.map((row, r) => r === rowIndex ? row.map((cell, c) => c === columnIndex ? value : cell) : row));
  };
  const addRow = () => setGrid((current) => [...current, Array.from({ length: current[0]?.length ?? 1 }, () => '')]);
  const addColumn = () => setGrid((current) => current.map((row) => [...row, '']));

  const handleSave = async () => {
    setIsSaving(true);
    setStatus(null);
    const fd = new FormData();
    fd.set('documentId', documentId);
    fd.set('values', JSON.stringify(grid));
    const result = await saveFichierSheetAction({} as any, fd);
    setStatus(result.error ?? result.success ?? null);
    setIsSaving(false);
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{sheetName}</p>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full border-collapse text-sm">
          <tbody>
            {grid.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  <td key={columnIndex} className="border p-0">
                    <input
                      className="w-40 min-w-24 border-0 bg-transparent px-2 py-1.5 outline-none focus:bg-card"
                      value={cell}
                      onChange={(event) => updateCell(rowIndex, columnIndex, event.target.value)}
                      aria-label={`Ligne ${rowIndex + 1}, colonne ${columnIndex + 1}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>Ajouter une ligne</Button>
        <Button type="button" variant="outline" size="sm" onClick={addColumn}>Ajouter une colonne</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleSave} disabled={isSaving}><Save className="size-4" /> {isSaving ? 'Enregistrement…' : 'Enregistrer'}</Button>
        {status && <p className="text-sm text-muted-foreground">{status}</p>}
      </div>
      <div className="space-y-2 border-t pt-4">
        <p className="text-sm font-medium">Génération intelligente IA</p>
        <Textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} rows={3} placeholder="Consigne en français pour remplir ou structurer le tableau…" />
        <Button variant="outline" disabled={!aiPrompt.trim()}><Sparkles className="size-4" /> Générer</Button>
      </div>
    </section>
  );
}
