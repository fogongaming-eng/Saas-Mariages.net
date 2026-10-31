'use client';

import { useActionState, useState } from 'react';
import { ExternalLink, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import {
  saveGoogleSheetAction,
  type GoogleSheetActionState,
} from '@/app/(app)/dashboard/tableur/actions';

type Sheet = {
  destinationId: number;
  email: string;
  title: string;
  sheetName: string;
  url: string;
  values: string[][];
};

function normalize(values: string[][]): string[][] {
  if (!values.length) return [['']];
  const width = Math.max(1, ...values.map((row) => row.length));
  return values.map((row) =>
    Array.from({ length: width }, (_, index) => row[index] ?? '')
  );
}

function Feedback({ state }: { state: GoogleSheetActionState }) {
  if (state.error)
    return (
      <p className="text-foreground text-sm" role="alert">
        {state.error}
      </p>
    );
  if (state.success)
    return (
      <p className="text-foreground text-sm" role="status">
        {state.success}
      </p>
    );
  return null;
}

export function SpreadsheetEditor({ sheet }: { sheet: Sheet }) {
  const [values, setValues] = useState<string[][]>(normalize(sheet.values));
  const [state, action] = useActionState(saveGoogleSheetAction, {});

  const updateCell = (rowIndex: number, columnIndex: number, value: string) => {
    setValues((current) =>
      current.map((row, r) =>
        r === rowIndex
          ? row.map((cell, c) => (c === columnIndex ? value : cell))
          : row
      )
    );
  };

  const addRow = () =>
    setValues((current) => [
      ...current,
      Array.from({ length: current[0]?.length ?? 1 }, () => ''),
    ]);
  const addColumn = () =>
    setValues((current) => current.map((row) => [...row, '']));

  return (
    <section className="p-8 space-y-8 bg-background rounded-2xl border border-border">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 className="truncate text-3xl font-semibold text-foreground">
            {sheet.title}
          </h2>
          <p className="text-muted-foreground text-base">
            {sheet.email} · {sheet.sheetName}
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <a href={sheet.url} target="_blank" rel="noreferrer">
            <ExternalLink className="inline-block mr-1" /> Ouvrir dans Google Sheets
          </a>
        </Button>
      </div>

      <form action={action} className="space-y-6">
        <input type="hidden" name="destinationId" value={sheet.destinationId} />
        <input type="hidden" name="values" value={JSON.stringify(values)} />

        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full border-collapse text-sm">
            <tbody>
              {values.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, columnIndex) => (
                    <td key={columnIndex} className="border border-border p-0">
                      <input
                        className="w-full min-w-0 border-0 bg-transparent px-4 py-3 focus:bg-muted focus:outline-none rounded-lg"
                        value={cell}
                        onChange={(event) =>
                          updateCell(rowIndex, columnIndex, event.target.value)
                        }
                        aria-label={`Ligne ${rowIndex + 1}, colonne ${columnIndex + 1}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRow}
          >
            Ajouter une ligne
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addColumn}
          >
            Ajouter une colonne
          </Button>
        </div>

        <Feedback state={state} />

        <SubmitButton className="w-full justify-center">
          <Save className="inline-block mr-2" /> Enregistrer dans Google Sheets
        </SubmitButton>

        <p className="text-muted-foreground text-sm">
          L’enregistrement remplace les valeurs de la feuille. Ouvrez-la dans Google
          Sheets pour conserver les formules et la mise en forme.
        </p>
      </form>
    </section>
  );
}
