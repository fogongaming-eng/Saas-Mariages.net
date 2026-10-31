"use client";

import * as React from "react";
import {
  ChevronRight,
  ExternalLink,
  File as FileIcon,
  FileSpreadsheet,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { TactileButton } from "@/components/ui/tactile-button";
import {
  driveIndexStatusAction,
  listDriveIndexAction,
  searchDriveIndexAction,
  syncDriveIndexAction,
} from "@/app/(app)/dashboard/drive-index/actions";
import {
  createFichierDocumentAction,
  createFichierFolderAction,
  createFichierSheetAction,
  deleteFichierAction,
  renameFichierAction,
} from "@/app/(app)/dashboard/fichiers/actions";
import type { DriveIndexItem, DriveIndexStatus } from "@/lib/drive/types";
import { DriveSuggestions } from "@/components/app/drive-suggestions";

type Crumb = { id: string | null; name: string };
type CreateKind = "folder" | "doc" | "sheet";
type ActionResult = { error?: string; success?: string };

const ROOT: Crumb = { id: null, name: "Mon Drive" };

const CREATE_LABELS: Record<CreateKind, { title: string; placeholder: string }> = {
  folder: { title: "Nouveau dossier", placeholder: "Nom du dossier" },
  doc: { title: "Nouveau document", placeholder: "Nom du document" },
  sheet: { title: "Nouveau tableur", placeholder: "Nom du tableur" },
};

function iconFor(kind: string) {
  switch (kind) {
    case "folder":
      return Folder;
    case "doc":
    case "pdf":
      return FileText;
    case "sheet":
      return FileSpreadsheet;
    case "image":
      return ImageIcon;
    default:
      return FileIcon;
  }
}

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function internalHref(item: DriveIndexItem): string | null {
  if (item.mimeType === "application/vnd.google-apps.document") return `/dashboard/fichiers/doc/${item.googleId}`;
  if (item.mimeType === "application/vnd.google-apps.spreadsheet") return `/dashboard/fichiers/sheet/${item.googleId}`;
  return null;
}

export function DriveExplorer() {
  const [trail, setTrail] = React.useState<Crumb[]>([ROOT]);
  const [items, setItems] = React.useState<DriveIndexItem[]>([]);
  const [status, setStatus] = React.useState<DriveIndexStatus | null>(null);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<DriveIndexItem[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState<CreateKind | null>(null);
  const [newName, setNewName] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const current = trail[trail.length - 1];

  const loadFolder = React.useCallback(async (parentId: string | null) => {
    setLoading(true);
    const res = await listDriveIndexAction(parentId);
    if (res.ok) {
      setItems(res.items);
      setError(null);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, []);

  const refreshStatus = React.useCallback(async () => {
    const res = await driveIndexStatusAction();
    if (res.ok) setStatus(res.status);
  }, []);

  const runSync = React.useCallback(
    async (full: boolean, parentId: string | null) => {
      setSyncing(true);
      setNotice(null);
      const res = await syncDriveIndexAction(full);
      if (res.ok) {
        setNotice(
          res.mode === "full"
            ? `Synchronisation complète : ${res.count} éléments.`
            : `Synchronisation : ${res.count} changement${res.count > 1 ? "s" : ""}.`,
        );
        setError(null);
        await loadFolder(parentId);
      } else {
        setError(res.error);
      }
      await refreshStatus();
      setSyncing(false);
    },
    [loadFolder, refreshStatus],
  );

  // Premier affichage : on lit l'index ; s'il n'a jamais été synchronisé, on lance la synchro.
  React.useEffect(() => {
    let active = true;
    (async () => {
      const res = await driveIndexStatusAction();
      if (!active) return;
      if (res.ok) {
        setStatus(res.status);
        if (!res.status.lastSyncAt) {
          await runSync(true, null);
          return;
        }
      }
      await loadFolder(null);
    })();
    return () => {
      active = false;
    };
  }, [loadFolder, runSync]);

  // Un dossier client créé ailleurs dans l'app : on resynchronise.
  const currentIdRef = React.useRef<string | null>(null);
  currentIdRef.current = current.id;
  React.useEffect(() => {
    const handler = () => {
      void runSync(false, currentIdRef.current);
    };
    window.addEventListener("aumatly:create-client-folder", handler);
    return () => window.removeEventListener("aumatly:create-client-folder", handler);
  }, [runSync]);

  // Recherche avec délai.
  React.useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      const res = await searchDriveIndexAction(q);
      if (active && res.ok) setResults(res.items);
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const openFolder = (item: DriveIndexItem) => {
    setTrail((prev) => [...prev, { id: item.googleId, name: item.name }]);
    void loadFolder(item.googleId);
  };

  const goTo = (index: number) => {
    const next = trail.slice(0, index + 1);
    setTrail(next);
    void loadFolder(next[next.length - 1].id);
  };

  // Après une action Drive : message, puis resynchronisation de l'index.
  const afterAction = async (res: ActionResult) => {
    if (res.error) {
      setError(res.error);
      return;
    }
    setError(null);
    await runSync(false, current.id);
    if (res.success) setNotice(res.success);
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!creating || !name) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("name", name);
    if (current.id) fd.set("parentId", current.id);
    const action =
      creating === "folder"
        ? createFichierFolderAction
        : creating === "doc"
          ? createFichierDocumentAction
          : createFichierSheetAction;
    const res = await action({}, fd);
    setBusy(false);
    if (!res.error) {
      setCreating(null);
      setNewName("");
    }
    await afterAction(res);
  };

  const renameItem = async (item: DriveIndexItem) => {
    const name = window.prompt("Nouveau nom", item.name);
    if (!name || !name.trim() || name.trim() === item.name) return;
    const fd = new FormData();
    fd.set("fileId", item.googleId);
    fd.set("name", name.trim());
    await afterAction(await renameFichierAction({}, fd));
  };

  const deleteItem = async (item: DriveIndexItem) => {
    if (!window.confirm(`Supprimer « ${item.name} » de Google Drive ?`)) return;
    const fd = new FormData();
    fd.set("fileId", item.googleId);
    const res = await deleteFichierAction({}, fd);
    if (!res.error) {
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setResults((prev) => (prev ? prev.filter((row) => row.id !== item.id) : prev));
    }
    await afterAction(res);
  };

  const startCreate = (kind: CreateKind) => {
    setCreating(kind);
    setNewName("");
  };

  const list = results ?? items;
  const searching = results !== null;

  return (
    <div className="tactile-stage min-h-screen px-4 py-8 text-white/80 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-white/60">
              Espace fichiers
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-white">Fichiers & Dossiers</h1>
            <p className="text-sm text-white/60">
              {status
                ? `${status.count} éléments indexés${
                    status.lastSyncAt ? ` · dernière synchro ${formatDate(status.lastSyncAt)}` : ""
                  }`
                : "Chargement de l'index…"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <TactileButton variant="secondary" size="md" onClick={() => startCreate("folder")}>
              <FolderPlus className="size-4" />
              Dossier
            </TactileButton>
            <TactileButton variant="secondary" size="md" onClick={() => startCreate("doc")}>
              <FilePlus className="size-4" />
              Document
            </TactileButton>
            <TactileButton variant="secondary" size="md" onClick={() => startCreate("sheet")}>
              <FileSpreadsheet className="size-4" />
              Tableur
            </TactileButton>
            <TactileButton
              variant="primary"
              size="md"
              loading={syncing}
              loadingText="Synchronisation…"
              onClick={() => void runSync(false, current.id)}
            >
              <RefreshCw className="size-4" />
              Synchroniser
            </TactileButton>
          </div>
        </div>

        {creating ? (
          <form
            onSubmit={submitCreate}
            className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4 sm:flex-row sm:items-center"
          >
            <span className="text-sm font-semibold text-white">
              {CREATE_LABELS[creating].title}
              <span className="font-normal text-white/60"> dans « {current.name} »</span>
            </span>
            <input
              autoFocus
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={CREATE_LABELS[creating].placeholder}
              className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none placeholder:text-white/50 focus:border-white/30"
            />
            <div className="flex gap-2">
              <TactileButton type="submit" variant="primary" size="md" loading={busy} loadingText="Création…">
                Créer
              </TactileButton>
              <TactileButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setCreating(null);
                  setNewName("");
                }}
              >
                Annuler
              </TactileButton>
            </div>
          </form>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </p>
        ) : null}

        <DriveSuggestions parentId={current.id} parentName={current.name} onChanged={() => void runSync(false, current.id)} />

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/60" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher par nom ou contenu…"
            className="w-full rounded-lg border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-white/50 focus:border-white/30"
          />
        </div>

        {!searching ? (
          <nav className="flex flex-wrap items-center gap-1 text-sm">
            {trail.map((crumb, index) => (
              <React.Fragment key={`${crumb.id ?? "root"}-${index}`}>
                {index > 0 ? <ChevronRight className="size-4 text-white/60" /> : null}
                <button
                  type="button"
                  onClick={() => goTo(index)}
                  className={
                    index === trail.length - 1
                      ? "font-semibold text-white"
                      : "text-white/60 hover:text-white"
                  }
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </nav>
        ) : (
          <p className="text-sm text-white/60">
            {list.length} résultat{list.length > 1 ? "s" : ""} pour « {query.trim()} »
          </p>
        )}

        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
          {loading && !searching ? (
            <li className="px-4 py-6 text-sm text-white/60">Chargement…</li>
          ) : list.length === 0 ? (
            <li className="px-4 py-6 text-sm text-white/60">
              {searching ? "Aucun résultat." : "Ce dossier est vide."}
            </li>
          ) : (
            list.map((item) => {
              const Icon = iconFor(item.kind);
              const isFolder = item.kind === "folder";
              const main = (
                <>
                  <Icon className="size-5 shrink-0 text-white/60" />
                  <span className="min-w-0 flex-1 truncate text-left text-white">{item.name}</span>
                  <span className="hidden text-xs text-white/60 sm:block">
                    {formatDate(item.modifiedAt)}
                  </span>
                  {isFolder && !searching ? (
                    <ChevronRight className="size-4 text-white/60" />
                  ) : (
                    <ExternalLink className="size-4 text-white/60" />
                  )}
                </>
              );
              const mainClass = "flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-sm";
              return (
                <li key={item.id} className="group flex items-center hover:bg-white/5">
                  {isFolder && !searching ? (
                    <button type="button" className={mainClass} onClick={() => openFolder(item)}>
                      {main}
                    </button>
                  ) : (
                    <a
                      className={mainClass}
                      href={internalHref(item) ?? item.webViewLink ?? `https://drive.google.com/file/d/${item.googleId}/view`}
                      target={internalHref(item) ? undefined : "_blank"}
                      rel="noreferrer"
                    >
                      {main}
                    </a>
                  )}
                  <div className="flex shrink-0 items-center gap-1 pr-3 opacity-60 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title="Renommer"
                      aria-label={`Renommer ${item.name}`}
                      onClick={() => void renameItem(item)}
                      className="rounded-md p-2 text-white/60 hover:bg-white/10 hover:text-white"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      title="Supprimer"
                      aria-label={`Supprimer ${item.name}`}
                      onClick={() => void deleteItem(item)}
                      className="rounded-md p-2 text-white/60 hover:bg-red-500/20 hover:text-red-200"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}