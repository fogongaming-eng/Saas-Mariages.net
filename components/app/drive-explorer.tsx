"use client";

import * as React from "react";
import {
  ArrowDown,
  ChevronRight,
  FilePlus,
  FileSpreadsheet,
  FolderPlus,
  LayoutGrid,
  List,
  Loader2,
  Orbit,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { TactileButton } from "@/components/ui/tactile-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/app/page-header";
import { cn } from "@/lib/utils";
import {
  driveIndexStatusAction,
  folderPathAction,
  galaxyDriveIndexAction,
  listDriveIndexAction,
  refreshDriveIndexAction,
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
import type { DriveGalaxyData, DriveIndexItem, DriveIndexStatus } from "@/lib/drive/types";
import { DRIVE_SORTS, SORT_LABELS, authorLabel, isDriveSort, sortDriveItems, type DriveSort } from "@/lib/drive/sort";
import { formatSize } from "@/lib/drive/galaxy";
import { DriveSuggestions } from "@/components/app/drive-suggestions";
import { DriveGalaxy } from "@/components/app/drive-galaxy";
import { DrivePreviewDialog } from "@/components/app/drive-preview-dialog";
import { DriveThumb } from "@/components/app/drive-thumb";

type Crumb = { id: string | null; name: string };
type CreateKind = "folder" | "doc" | "sheet";
type ActionResult = { error?: string; success?: string };
type View = "liste" | "galerie" | "galaxie";

const ROOT: Crumb = { id: null, name: "Mon Drive" };
const STORAGE_KEY = "aumatly:fichiers";
const VIEWS: { key: View; label: string; icon: typeof List }[] = [
  { key: "liste", label: "Liste", icon: List },
  { key: "galerie", label: "Galerie", icon: LayoutGrid },
  { key: "galaxie", label: "Galaxie", icon: Orbit },
];
const COLUMNS: { sort: DriveSort; label: string; className: string }[] = [
  { sort: "auteur", label: "Auteur", className: "hidden w-32 md:flex" },
  { sort: "date", label: "Modifié", className: "hidden w-24 sm:flex" },
  { sort: "taille", label: "Taille", className: "hidden w-24 justify-end sm:flex" },
];

const CREATE_LABELS: Record<CreateKind, { title: string; placeholder: string }> = {
  folder: { title: "Nouveau dossier", placeholder: "Nom du dossier" },
  doc: { title: "Nouveau document", placeholder: "Nom du document" },
  sheet: { title: "Nouveau tableur", placeholder: "Nom du tableur" },
};

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function syncedAgo(value: string | null) {
  if (!value) return "";
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "à jour à l’instant";
  if (minutes < 60) return `à jour il y a ${minutes} min`;
  if (minutes < 24 * 60) return `à jour il y a ${Math.round(minutes / 60)} h`;
  return `lu le ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(value))}`;
}

/** Poids affiché : celui du fichier, ou celui de tout ce que contient le dossier. */
function sizeLabel(item: DriveIndexItem) {
  if (item.kind === "folder") {
    if (item.size) return formatSize(item.size);
    return item.childCount ? `${item.childCount} fichier${item.childCount > 1 ? "s" : ""}` : "Vide";
  }
  return formatSize(item.size);
}

function folderSummary(item: DriveIndexItem) {
  const files = item.childCount ?? 0;
  const count = files ? `${files} fichier${files > 1 ? "s" : ""}` : "Vide";
  return item.size ? `${count} · ${formatSize(item.size)}` : count;
}

function metaLine(item: DriveIndexItem) {
  if (item.kind === "folder") return folderSummary(item);
  return [authorLabel(item), formatDate(item.modifiedAt), item.size ? formatSize(item.size) : null].filter(Boolean).join(" · ");
}

export function DriveExplorer() {
  const [trail, setTrail] = React.useState<Crumb[]>([ROOT]);
  const [items, setItems] = React.useState<DriveIndexItem[]>([]);
  const [status, setStatus] = React.useState<DriveIndexStatus | null>(null);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<DriveIndexItem[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [firstRead, setFirstRead] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notConnected, setNotConnected] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState<CreateKind | null>(null);
  const [newName, setNewName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [view, setView] = React.useState<View>("liste");
  const [sort, setSort] = React.useState<DriveSort>("nom");
  const [galaxy, setGalaxy] = React.useState<DriveGalaxyData | null>(null);
  const [preview, setPreview] = React.useState<DriveIndexItem | null>(null);

  const current = trail[trail.length - 1]!;
  const currentIdRef = React.useRef<string | null>(null);
  currentIdRef.current = current.id;
  const viewRef = React.useRef<View>(view);
  viewRef.current = view;
  const prefsLoaded = React.useRef(false);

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

  const loadGalaxy = React.useCallback(async () => {
    const res = await galaxyDriveIndexAction();
    if (res.ok) setGalaxy({ items: res.items, total: res.total });
    else setError(res.error);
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
            ? `Drive lu en entier : ${res.count} élément${res.count > 1 ? "s" : ""}.`
            : `Synchronisation : ${res.count} changement${res.count > 1 ? "s" : ""}.`,
        );
        setError(null);
        setNotConnected(false);
        setGalaxy(null);
        await loadFolder(parentId);
        if (viewRef.current === "galaxie") void loadGalaxy();
      } else {
        setError(res.error);
        setNotConnected(Boolean(res.google));
        setLoading(false);
      }
      await refreshStatus();
      setSyncing(false);
    },
    [loadFolder, loadGalaxy, refreshStatus],
  );

  // Premier affichage : l'index tout de suite, puis les changements du Drive relus sans attendre. Jamais lu (ou lu par
  // une ancienne version) : lecture complète du Drive.
  React.useEffect(() => {
    let active = true;
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as { view?: unknown; sort?: unknown };
      if (VIEWS.some((entry) => entry.key === saved.view)) setView(saved.view as View);
      if (isDriveSort(saved.sort)) setSort(saved.sort);
    } catch {
      // Préférences illisibles (navigation privée…) : affichage par défaut.
    }
    prefsLoaded.current = true;
    (async () => {
      const res = await driveIndexStatusAction();
      if (!active) return;
      if (!res.ok) {
        setError(res.error);
        setLoading(false);
        return;
      }
      setStatus(res.status);
      if (res.status.needsFullSync) {
        setFirstRead(true);
        await runSync(true, null);
        if (active) setFirstRead(false);
        return;
      }
      await loadFolder(null);
      const refreshed = await refreshDriveIndexAction();
      if (!active) return;
      if (refreshed.ok && refreshed.changed > 0) {
        setGalaxy(null);
        await loadFolder(currentIdRef.current);
        if (viewRef.current === "galaxie") void loadGalaxy();
      } else if (!refreshed.ok) {
        setError(refreshed.error);
        setNotConnected(Boolean(refreshed.google));
      }
      void refreshStatus();
    })();
    return () => {
      active = false;
    };
  }, [loadFolder, loadGalaxy, refreshStatus, runSync]);

  // Affichage et tri retenus pour la prochaine visite (sur cet appareil).
  React.useEffect(() => {
    if (!prefsLoaded.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ view, sort }));
    } catch {
      // Stockage indisponible : rien à retenir.
    }
  }, [view, sort]);

  React.useEffect(() => {
    if (view === "galaxie" && !galaxy) void loadGalaxy();
  }, [view, galaxy, loadGalaxy]);

  // Un dossier client créé ailleurs dans l'app : on resynchronise.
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

  // Depuis la recherche ou la galaxie : le dossier s'ouvre en liste, avec son vrai chemin.
  const openFolderAnywhere = async (item: DriveIndexItem) => {
    setQuery("");
    setResults(null);
    if (viewRef.current === "galaxie") setView("liste");
    setTrail([ROOT, { id: item.googleId, name: item.name }]);
    void loadFolder(item.googleId);
    const res = await folderPathAction(item.googleId);
    if (res.ok && res.path.length) setTrail([ROOT, ...res.path]);
  };

  const goTo = (index: number) => {
    const next = trail.slice(0, index + 1);
    setTrail(next);
    void loadFolder(next[next.length - 1]!.id);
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
    setPreview(null);
    const fd = new FormData();
    fd.set("fileId", item.googleId);
    fd.set("name", name.trim());
    await afterAction(await renameFichierAction({}, fd));
  };

  const deleteItem = async (item: DriveIndexItem) => {
    if (!window.confirm(`Supprimer « ${item.name} » de Google Drive ?`)) return;
    setPreview(null);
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

  const searching = results !== null && view !== "galaxie";
  const list = React.useMemo(() => sortDriveItems(results ?? items, sort), [results, items, sort]);
  const open = (item: DriveIndexItem) => {
    if (item.kind !== "folder") setPreview(item);
    else if (searching) void openFolderAnywhere(item);
    else openFolder(item);
  };

  const emptyMessage = firstRead
    ? "Première lecture de votre Drive : vos dossiers et vos fichiers arrivent (une minute au plus)."
    : searching
      ? "Aucun résultat."
      : "Ce dossier est vide.";

  return (
    <div className="text-foreground/80">
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader
          title="Fichiers"
          description={
            status
              ? `${status.count} élément${status.count > 1 ? "s" : ""} dans votre Drive${status.lastSyncAt ? `, ${syncedAgo(status.lastSyncAt)}` : ""}`
              : "Lecture de votre Drive…"
          }
        >
          <Button variant="outline" onClick={() => void runSync(false, current.id)} disabled={syncing}>
            <RefreshCw aria-hidden className={cn(syncing && "animate-spin motion-reduce:animate-none")} />
            {syncing ? "Actualisation…" : "Actualiser"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                <Plus aria-hidden /> Nouveau
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6}>
              <DropdownMenuItem onSelect={() => startCreate("folder")}>
                <FolderPlus aria-hidden className="size-4 opacity-70" />
                Dossier
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => startCreate("doc")}>
                <FilePlus aria-hidden className="size-4 opacity-70" />
                Document
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => startCreate("sheet")}>
                <FileSpreadsheet aria-hidden className="size-4 opacity-70" />
                Tableur
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </PageHeader>

        {creating ? (
          <form
            onSubmit={submitCreate}
            className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-4 sm:flex-row sm:items-center"
          >
            <span className="text-sm font-semibold text-foreground">
              {CREATE_LABELS[creating].title}
              <span className="font-normal text-muted-foreground"> dans « {current.name} »</span>
            </span>
            <input
              autoFocus
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={CREATE_LABELS[creating].placeholder}
              aria-label={CREATE_LABELS[creating].placeholder}
              className="flex-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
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
          <div role="alert" className="flex flex-col gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            {notConnected ? (
              <a href="/api/google/start" className="shrink-0 font-medium text-foreground underline-offset-4 hover:underline">
                Relier Google Drive
              </a>
            ) : null}
          </div>
        ) : null}
        {notice ? (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}</p>
        ) : null}

        <DriveSuggestions parentId={current.id} parentName={current.name} onChanged={() => void runSync(false, current.id)} />

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={view === "galaxie" ? "Repérer un fichier dans la galaxie…" : "Rechercher par nom ou contenu…"}
              aria-label="Rechercher un fichier"
              className="w-full rounded-lg border border-border bg-muted/50 py-2.5 pl-10 pr-4 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="radiogroup" aria-label="Affichage" className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
              {VIEWS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={view === key}
                  onClick={() => setView(key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition ${
                    view === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            {view !== "galaxie" ? (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                Trier par
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as DriveSort)}
                  className="rounded-lg border border-border bg-muted/50 px-2 py-1.5 text-sm text-foreground outline-none focus:border-ring"
                >
                  {DRIVE_SORTS.map((key) => (
                    <option key={key} value={key} className="bg-[var(--tactile-l1)]">
                      {SORT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </div>

        {view !== "galaxie" ? (
          !searching ? (
            <nav aria-label="Chemin du dossier" className="flex flex-wrap items-center gap-1 text-sm">
              {trail.map((crumb, index) => (
                <React.Fragment key={`${crumb.id ?? "root"}-${index}`}>
                  {index > 0 ? <ChevronRight className="size-4 text-muted-foreground" /> : null}
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    className={index === trail.length - 1 ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
          ) : (
            <p className="text-sm text-muted-foreground">
              {list.length} résultat{list.length > 1 ? "s" : ""} pour « {query.trim()} »
            </p>
          )
        ) : null}

        {view === "galaxie" ? (
          galaxy ? (
            galaxy.items.length ? (
              <DriveGalaxy
                items={galaxy.items}
                total={galaxy.total}
                highlight={query}
                onOpen={setPreview}
                onOpenFolder={(item) => void openFolderAnywhere(item)}
              />
            ) : (
              <p className="rounded-xl border border-border bg-muted/50 px-4 py-6 text-sm text-muted-foreground">{emptyMessage}</p>
            )
          ) : (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-4 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> La galaxie se forme…
            </p>
          )
        ) : loading && !searching ? (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-4 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {firstRead ? emptyMessage : "Chargement…"}
          </p>
        ) : list.length === 0 ? (
          <p className="rounded-xl border border-border bg-muted/50 px-4 py-6 text-sm text-muted-foreground">{emptyMessage}</p>
        ) : view === "galerie" ? (
          <ul aria-label="Fichiers" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="group flex w-full flex-col overflow-hidden rounded-xl border border-border bg-muted/50 text-left transition hover:border-input"
                >
                  <span className="block aspect-[4/3] w-full overflow-hidden">
                    <DriveThumb item={item} iconClassName="size-10" className="transition duration-300 group-hover:scale-105" />
                  </span>
                  <span className="block min-w-0 p-3">
                    <span className="block truncate text-sm text-foreground">{item.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{metaLine(item)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-muted/50">
            <div className="hidden items-center gap-3 border-b border-border px-4 py-2 text-xs text-muted-foreground sm:flex">
              <button type="button" onClick={() => setSort("nom")} className="flex flex-1 items-center gap-1 pl-12 text-left hover:text-foreground" aria-pressed={sort === "nom"}>
                Nom {sort === "nom" ? <ArrowDown className="size-3" aria-hidden /> : null}
              </button>
              {COLUMNS.map((column) => (
                <button
                  key={column.sort}
                  type="button"
                  onClick={() => setSort(column.sort)}
                  aria-pressed={sort === column.sort}
                  className={`${column.className} items-center gap-1 hover:text-foreground`}
                >
                  {column.label} {sort === column.sort ? <ArrowDown className="size-3" aria-hidden /> : null}
                </button>
              ))}
              <span className="w-[4.5rem]" aria-hidden />
            </div>
            <ul aria-label="Fichiers" className="divide-y divide-border-subtle">
              {list.map((item) => {
                const isFolder = item.kind === "folder";
                return (
                  <li key={item.id} className="group flex items-center hover:bg-primary/90/5">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm sm:px-4" onClick={() => open(item)}>
                      <span className="size-9 shrink-0 overflow-hidden rounded-md border border-border">
                        <DriveThumb item={item} iconClassName="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-foreground">{item.name}</span>
                        <span className="block truncate text-xs text-muted-foreground sm:hidden">{metaLine(item)}</span>
                      </span>
                      <span className="hidden w-32 truncate text-xs text-muted-foreground md:block">{isFolder ? "" : authorLabel(item)}</span>
                      <span className="hidden w-24 text-xs text-muted-foreground sm:block">{formatDate(item.modifiedAt)}</span>
                      <span className="hidden w-24 text-right text-xs text-muted-foreground sm:block">{sizeLabel(item)}</span>
                      {isFolder ? <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <span className="w-4 shrink-0" aria-hidden />}
                    </button>
                    <div className="flex shrink-0 items-center gap-1 pr-2 opacity-60 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        title="Renommer"
                        aria-label={`Renommer ${item.name}`}
                        onClick={() => void renameItem(item)}
                        className="rounded-md p-2 text-muted-foreground hover:bg-primary/90/10 hover:text-foreground"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        title="Supprimer"
                        aria-label={`Supprimer ${item.name}`}
                        onClick={() => void deleteItem(item)}
                        className="rounded-md p-2 text-muted-foreground hover:bg-red-500/20 hover:text-red-200"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <DrivePreviewDialog
        item={preview}
        onClose={() => setPreview(null)}
        onRename={(item) => void renameItem(item)}
        onDelete={(item) => void deleteItem(item)}
      />
    </div>
  );
}
