"use client";

import * as React from "react";
import Link from "next/link";
import { Folder, HardDrive, Download, RefreshCw, Plus, ExternalLink } from "lucide-react";

import { TactileFolder } from "@/components/ui/tactile-folder";
import {
  TactileDialog,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
  TactileDialogClose,
} from "@/components/ui/tactile-dialog";
import { TactileButton } from "@/components/ui/tactile-button";
import {
  syncDriveFolders,
  type DriveSyncFolder,
  type DriveSyncFile,
} from "@/lib/drive-sync";

export function FilesPage() {
  const [folders, setFolders] = React.useState<DriveSyncFolder[]>([]);
  const [connected, setConnected] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<DriveSyncFolder | null>(null);
  const [syncing, setSyncing] = React.useState(false);
  const [folderOpen, setFolderOpen] = React.useState(false);
  const [folderName, setFolderName] = React.useState("");
  const [needsScopeUpdate, setNeedsScopeUpdate] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  const applyResult = React.useCallback((result: Awaited<ReturnType<typeof syncDriveFolders>>) => {
    const list = Array.isArray(result) ? result : (result as { folders?: DriveSyncFolder[] }).folders ?? [];
    setFolders(list);
    setConnected(Boolean((result as { connected?: boolean }).connected));
    setError((result as { error?: string }).error ?? null);
    setNeedsScopeUpdate(Boolean((result as { needsScopeUpdate?: boolean }).needsScopeUpdate));
  }, []);

  React.useEffect(() => {
    let active = true;
    syncDriveFolders()
      .then((result) => {
        if (!active) return;
        applyResult(result);
      })
      .catch((caught) => {
        if (!active) return;
        setFolders([]);
        setConnected(false);
        setError(caught instanceof Error ? caught.message : "Google Drive hors-ligne");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [applyResult]);

  React.useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<DriveSyncFolder>).detail;
      if (!detail?.name) return;
      setFolders((current) => [detail, ...current]);
      setNotice(`Dossier « ${detail.name} » ajouté.`);
    };
    window.addEventListener("aumatly:create-client-folder", handler);
    return () => window.removeEventListener("aumatly:create-client-folder", handler);
  }, []);

  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncDriveFolders();
      applyResult(result);
    } catch (caught) {
      setFolders([]);
      setConnected(false);
      setError(caught instanceof Error ? caught.message : "Google Drive hors-ligne");
    } finally {
      setSyncing(false);
    }
  };

  const showEmptyDriveState = ready && !connected;

  return (
    <div className="tactile-stage min-h-screen px-4 py-8 text-[var(--tactile-soft)] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--tactile-dim)]">
              Espace fichiers
            </p>
            <h1 className="text-2xl font-bold text-white tracking-tight">Fichiers & Dossiers</h1>
            <p className="max-w-2xl text-sm text-[var(--tactile-dim)]">
              Organisez vos documents, pièces jointes et modèles dans des dossiers tactiles synchronisés avec Google Drive.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <TactileButton variant="secondary" size="md" onClick={() => setFolderOpen(true)}>
              <Plus className="size-4" />
              Nouveau dossier
            </TactileButton>
            <TactileButton
              variant="primary"
              size="md"
              loading={syncing}
              loadingText="Synchronisation…"
              onClick={handleSync}
            >
              <RefreshCw className="size-4" />
              Synchroniser Google Drive
            </TactileButton>
          </div>
        </header>

        {error ? (
          <div role="alert" className="rounded-lg border border-[var(--tactile-red)]/40 bg-[var(--tactile-red)]/10 px-4 py-3 text-sm text-[var(--tactile-soft)]">
            {error}
          </div>
        ) : null}

        {showEmptyDriveState ? (
          <section
            aria-label="Connexion Google Drive"
            className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-[var(--tactile-sep)] bg-[#121214] px-6 py-12 text-center"
          >
            <HardDrive className="size-10 text-[var(--tactile-dim)]" />
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-white">Connectez votre Google Drive pour synchroniser vos dossiers</h2>
              <p className="max-w-md text-sm text-[var(--tactile-dim)]">
                Aucun dossier fictif n'est affiché. Connectez votre compte Google pour afficher vos vrais dossiers et fichiers.
              </p>
            </div>
            <TactileButton asChild variant="primary" size="md">
              <Link href="/api/google/sign-in?services=drive">Connecter Google Drive</Link>
            </TactileButton>
          </section>
        ) : null}

        {!showEmptyDriveState ? (
          <TactileDialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
            <section aria-label="Grille de dossiers">
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {folders.map((folder) => (
                  <TactileFolder
                    key={folder.id}
                    title={folder.name}
                    description={folder.count}
                    variant={folder.variant}
                    art={folder.art}
                    action="+"
                    actionLabel={`Actions ${folder.name}`}
                    onClick={() => setSelected(folder)}
                  >
                    <div className="text-xs opacity-70">
                      {folder.subfolders?.length
                        ? `${folder.subfolders.length} sous-dossier(s)`
                        : "Ouvrir le dossier"}
                    </div>
                  </TactileFolder>
                ))}
              </div>
            </section>

            <TactileDialogContent className="max-w-2xl">
              {selected ? (
                <>
                  <TactileDialogHeader>
                    <TactileDialogTitle>{selected.name}</TactileDialogTitle>
                    <TactileDialogDescription>
                      {selected.count} · Synchronisé avec Google Drive
                    </TactileDialogDescription>
                  </TactileDialogHeader>

                  <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
                    {selected.subfolders && selected.subfolders.length > 0 ? (
                      <div className="space-y-2">
                        <h3 className="text-sm font-medium text-[var(--tactile-soft)]">Sous-dossiers</h3>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {selected.subfolders.map((sub) => (
                            <div
                              key={sub}
                              className="flex items-center gap-2 rounded-lg border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] px-3 py-2 text-sm"
                            >
                              <Folder className="size-4 text-[var(--tactile-dim)]" />
                              <span>{sub}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <h3 className="text-sm font-medium text-[var(--tactile-soft)]">Fichiers</h3>
                      {selected.files.length === 0 ? (
                        <p className="text-sm text-[var(--tactile-dim)]">Aucun fichier dans ce dossier.</p>
                      ) : (
                        <ul className="space-y-2">
                          {selected.files.map((file: DriveSyncFile) => (
                            <li
                              key={file.id}
                              className="flex flex-col gap-2 rounded-lg border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] p-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0 space-y-1">
                                <p className="truncate text-sm font-medium text-[var(--tactile-soft)]">
                                  {file.name}
                                </p>
                                <p className="text-xs text-[var(--tactile-dim)]">
                                  {file.type} · {file.size} · {file.date} · {file.source}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <TactileButton asChild size="sm" variant="quiet">
                                  <a
                                    href={file.downloadUrl ?? file.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    download
                                  >
                                    <Download className="size-4" />
                                    <span>Télécharger</span>
                                  </a>
                                </TactileButton>
                                <TactileButton asChild size="sm" variant="quiet">
                                  <a href={file.openUrl ?? file.url} target="_blank" rel="noreferrer">
                                    <ExternalLink className="size-4" />
                                    <span>Ouvrir dans Drive</span>
                                  </a>
                                </TactileButton>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <TactileDialogFooter>
                    <TactileDialogClose asChild>
                      <TactileButton variant="quiet">Fermer</TactileButton>
                    </TactileDialogClose>
                  </TactileDialogFooter>
                </>
              ) : null}
            </TactileDialogContent>
          </TactileDialog>
        ) : null}

        {!ready && folders.length === 0 && !showEmptyDriveState ? (
          <p className="text-sm text-[var(--tactile-dim)]">Chargement des dossiers...</p>
        ) : null}

        {notice ? (
          <div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] px-4 py-2 text-sm text-[var(--tactile-soft)] shadow-[var(--tactile-e2)]">
            {notice}
          </div>
        ) : null}

        <TactileDialog open={folderOpen} onOpenChange={setFolderOpen}>
          <TactileDialogContent accent="violet">
            <TactileDialogHeader>
              <TactileDialogTitle>Nouveau dossier</TactileDialogTitle>
              <TactileDialogDescription>Le dossier est ajouté à la section Fichiers.</TactileDialogDescription>
            </TactileDialogHeader>
            <div className="space-y-2">
              <label className="text-sm font-medium text-[var(--tactile-soft)]" htmlFor="new-folder-name">
                Nom du dossier
              </label>
              <input
                id="new-folder-name"
                className="w-full rounded-md border border-[var(--tactile-sep)] bg-[var(--tactile-l1)] px-3 py-2 text-sm text-[var(--tactile-soft)]"
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="Nouveau client"
              />
            </div>
            <TactileDialogFooter>
              <TactileButton variant="quiet" onClick={() => setFolderOpen(false)}>
                Annuler
              </TactileButton>
              <TactileButton
                variant="accent"
                accent="violet"
                onClick={() => {
                  const name = folderName.trim();
                  if (!name) return;
                  const detail: DriveSyncFolder = {
                    id: `local-${Date.now()}`,
                    name,
                    variant: "light",
                    art: "linear-gradient(135deg, var(--tactile-violet), var(--tactile-cyan))",
                    count: "0 fichier",
                    files: [],
                    subfolders: [],
                  };
                  window.dispatchEvent(new CustomEvent("aumatly:create-client-folder", { detail }));
                  setFolderOpen(false);
                  setFolderName("");
                }}
              >
                Créer
              </TactileButton>
            </TactileDialogFooter>
          </TactileDialogContent>
        </TactileDialog>
      </div>
    </div>
  );
}

export default FilesPage;
