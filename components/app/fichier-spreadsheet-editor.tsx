'use client';

import { useState } from 'react';
import { Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { saveFichierSheetAction } from '@/app/(app)/dashboard/fichiers/actions';

function normalize(values: string[][]): string[][] {
  if (!values.length) return [['']];
  const width = Math.max(1, ...values.map((row) => row.length));
  return values.map((row) =>
    Array.from({ length: width }, (_, index) => row[index] ?? '')
  );
}

export function FichierSpreadsheetEditor({
  documentId,
  title,
  sheetName,
  values,
}: {
  documentId: string;
  title: string;
  sheetName: string;
  values: string[][];
}) {
  const [grid, setGrid] = useState<string[][]>(normalize(values));
  const [status, setStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');

  const updateCell = (rowIndex: number, columnIndex: number, value: string) => {
    setGrid((current) =>
      current.map((row, r) =>
        r === rowIndex
          ? row.map((cell, c) => (c === columnIndex ? value : cell))
          : row
      )
    );
  };
  const addRow = () =>
    setGrid((current) => [
      ...current,
      Array.from({ length: current[0]?.length ?? 1 }, () => ''),
    ]);
  const addColumn = () =>
    setGrid((current) => current.map((row) => [...row, '']));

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
    <section className="p-8 space-y-10 bg-background text-foreground">
      {/* Header */}
      <div className="space-y-2">
        <h2 className="text-3xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{sheetName}</p>
      </div>

      {/* Spreadsheet */}
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="min-w-full border-collapse text-sm">
          <tbody>
            {grid.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  <td key={columnIndex} className="border border-border p-2">
                    <input
                      className="w-full min-w-[8rem] rounded-md bg-card px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
                      value={cell}
                      onChange={(e) =>
                        updateCell(rowIndex, columnIndex, e.target.value)
                      }
                      aria-label={`Ligne ${rowIndex + 1}, colonne ${
                        columnIndex + 1
                      }`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap gap-4">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          Ajouter une ligne
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={addColumn}>
          Ajouter une colonne
        </Button>
      </div>

      {/* Save actions */}
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={handleSave} disabled={isSaving}>
          <Save className="size-4" />{' '}
          {isSaving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
        {status && (
          <p className="text-sm text-muted-foreground">{status}</p>
        )}
      </div>

      {/* AI Generation */}
      <div className="space-y-4 border-t border-border pt-8">
        <p className="text-base font-medium text-foreground">
          Génération intelligente IA
        </p>
        <Textarea
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          rows={3}
          placeholder="Consigne en français pour remplir ou structurer le tableau…"
          className="bg-card rounded-md"
        />
        <Button variant="outline" disabled={!aiPrompt.trim()}>
          <Sparkles className="size-4" /> Générer
        </Button>
      </div>
    </section>
  );
}
