"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { importCouples } from "./actions";

export function CouplesImport() {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const handleFile = React.useCallback(async (file: File | null) => {
    if (!file) return;
    setPending(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await importCouples(formData);
      if (result.error) {
        setMessage(result.error);
      } else {
        setMessage(`${result.imported} client${result.imported > 1 ? "s" : ""} importé${result.imported > 1 ? "s" : ""}.`);
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Import impossible.");
    } finally {
      setPending(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }, [router]);

  return (
    <div
      className="flex items-center gap-2"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        handleFile(event.dataTransfer.files?.[0] ?? null);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
      />
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => inputRef.current?.click()}
        className={dragging ? "border-primary" : undefined}
      >
        <Upload className="size-4" aria-hidden />
        {pending ? "Import en cours…" : "Importer Excel ou CSV"}
      </Button>
      {message ? <span className="text-sm text-muted-foreground">{message}</span> : null}
    </div>
  );
}