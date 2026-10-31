"use client";

import * as React from "react";
import { Check, Sparkles, X } from "lucide-react";

import { TactileButton } from "@/components/ui/tactile-button";
import {
  acceptDriveSuggestionAction,
  listDriveSuggestionsAction,
  rejectDriveSuggestionAction,
  suggestDriveFolderAction,
} from "@/app/(app)/dashboard/drive-index/suggest-actions";
import type { DriveSuggestionDto } from "@/lib/drive/suggest-types";

type Props = {
  parentId: string | null;
  parentName: string;
  onChanged: () => void;
};

export function DriveSuggestions({ parentId, parentName, onChanged }: Props) {
  const [items, setItems] = React.useState<DriveSuggestionDto[]>([]);
  const [running, setRunning] = React.useState(false);
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await listDriveSuggestionsAction();
    if (res.ok) setItems(res.items);
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const analyse = async () => {
    setRunning(true);
    setError(null);
    setMessage(null);
    const res = await suggestDriveFolderAction(parentId);
    if (res.ok) {
      setMessage(
        res.message ??
          `${res.created} proposition${res.created > 1 ? "s" : ""} sur ${res.analysed} fichier${res.analysed > 1 ? "s" : ""} analysé${res.analysed > 1 ? "s" : ""}.`,
      );
      await load();
    } else {
      setError(res.error);
    }
    setRunning(false);
  };

  const decide = async (item: DriveSuggestionDto, accept: boolean) => {
    setBusyId(item.id);
    setError(null);
    const res = accept ? await acceptDriveSuggestionAction(item.id) : await rejectDriveSuggestionAction(item.id);
    if (res.ok) {
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      if (accept) onChanged();
    } else {
      setError(res.error);
    }
    setBusyId(null);
  };

  return (
    <section className="space-y-6 rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="size-4" />
            Tri intelligent
          </h2>
          <p className="text-xs text-muted-foreground">
            L&apos;IA propose un dossier pour chaque fichier. Rien n&apos;est déplacé sans ton accord.
          </p>
        </div>
        <TactileButton
          variant="secondary"
          size="md"
          loading={running}
          loadingText="Analyse…"
          onClick={() => void analyse()}
        >
          <Sparkles className="size-4" />
          Analyser « {parentName} »
        </TactileButton>
      </div>

      {error ? (
        <p className="rounded-lg border border-primary bg-muted px-4 py-2 text-xs text-muted-foreground">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}

      {items.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <p className="truncate text-foreground">
                  {item.itemName}
                  <span className="text-muted-foreground"> → </span>
                  <span className="font-semibold">{item.targetFolderName ?? "?"}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.reason ?? "Aucune raison fournie."}
                  {item.confidence !== null ? ` · confiance ${item.confidence} %` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-3">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void decide(item, true)}
                  className="flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  <Check className="size-3.5" />
                  Accepter
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void decide(item, false)}
                  className="flex items-center gap-1 rounded-full bg-muted px-4 py-2 text-xs text-foreground hover:bg-muted/80 disabled:opacity-50"
                >
                  <X className="size-3.5" />
                  Refuser
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
