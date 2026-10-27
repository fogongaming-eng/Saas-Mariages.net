'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpDown, FileText, Folder, FolderOpen, FolderPlus, MoreVertical, Plus, Search, Sparkles, Table2, Trash2, Pencil,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  createFichierDocumentAction,
  createFichierFolderAction,
  createFichierSheetAction,
  deleteFichierAction,
  organizeFichiersAction,
  renameFichierAction,
} from '@/app/(app)/dashboard/fichiers/actions';

export type ExplorerFile = {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  webViewLink?: string;
};

function iconFor(file: ExplorerFile) {
  if (file.mimeType?.includes('folder')) return Folder;
  if (file.mimeType?.includes('spreadsheet')) return Table2;
  return FileText;
}

function hrefFor(file: ExplorerFile) {
  if (file.mimeType?.includes('spreadsheet')) return `/dashboard/fichiers/sheet/${file.id}`;
  if (file.mimeType?.includes('document')) return `/dashboard/fichiers/doc/${file.id}`;
  return null;
}

export function FileExplorer({ initialFiles }: { initialFiles: ExplorerFile[] }) {
  const router = useRouter();
  const [files, setFiles] = useState<ExplorerFile[]>(initialFiles);
  const [currentFolderId, setCurrentFolderId] = useState<string | undefined>(undefined);
  const [path, setPath] = useState<string[]>(['Fichiers']);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [newType, setNewType] = useState<'folder' | 'doc' | 'sheet' | null>(null);
  const [newName, setNewName] = useState('');
  const [actionFile, setActionFile] = useState<ExplorerFile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isPending, startTransition] = useTransition();

  const filtered = files
    .filter((file) => file.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => {
      const aFolder = a.mimeType?.includes('folder') ? 0 : 1;
      const bFolder = b.mimeType?.includes('folder') ? 0 : 1;
      if (aFolder !== bFolder) return aFolder - bFolder;
      return a.name.localeCompare(b.name);
    });
  const openFolder = async (file: ExplorerFile) => {
    if (!file.mimeType?.includes('folder')) return;
    const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
    const next = await listFichiersFolderAction(file.id);
    setFiles(next as ExplorerFile[]);
    setCurrentFolderId(file.id);
    setPath((p) => [...p, file.name]);
  };

  const goBreadcrumb = async (index: number) => {
    void index;
    const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
    const next = await listFichiersFolderAction(undefined);
    setFiles(next as ExplorerFile[]);
    setCurrentFolderId(undefined);
    setPath(['Fichiers']);
  };

  const submitNew = () => {
    const fd = new FormData();
    fd.set('name', newName);
    if (currentFolderId) fd.set('parentId', currentFolderId);
    startTransition(async () => {
      if (newType === 'folder') await createFichierFolderAction({} as any, fd);
      if (newType === 'doc') await createFichierDocumentAction({} as any, fd);
      if (newType === 'sheet') await createFichierSheetAction({} as any, fd);
      const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
      const next = await listFichiersFolderAction(currentFolderId);
      setFiles(next as ExplorerFile[]);
      setNewType(null);
      setNewName('');
      router.refresh();
    });
  };

  const submitRename = () => {
    if (!actionFile) return;
    const fd = new FormData();
    fd.set('fileId', actionFile.id);
    fd.set('name', renameValue);
    startTransition(async () => {
      await renameFichierAction({} as any, fd);
      const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
      const next = await listFichiersFolderAction(currentFolderId);
      setFiles(next as ExplorerFile[]);
      setActionFile(null);
      router.refresh();
    });
  };

  const submitDelete = (file: ExplorerFile) => {
    const fd = new FormData();
    fd.set('fileId', file.id);
    startTransition(async () => {
      await deleteFichierAction({} as any, fd);
      const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
      const next = await listFichiersFolderAction(currentFolderId);
      setFiles(next as ExplorerFile[]);
      router.refresh();
    });
  };

  const runOrganize = () => {
    const fd = new FormData();
    startTransition(async () => {
      await organizeFichiersAction({} as any, fd);
      const { listFichiersFolderAction } = await import('@/app/(app)/dashboard/fichiers/actions');
      const next = await listFichiersFolderAction(currentFolderId);
      setFiles(next as ExplorerFile[]);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="text-muted-foreground absolute left-2.5 top-2.5 size-4" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher…" className="pl-8" />
        </div>
        <div className="relative">
          <Button onClick={() => setMenuOpen((v) => !v)}><Plus className="size-4" /> Nouveau</Button>
          {menuOpen && (
            <div className="bg-card absolute right-0 z-20 mt-1 w-56 rounded-lg border p-1 shadow-lg">
              <button className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm" onClick={() => { setNewType('folder'); setMenuOpen(false); setNewName(''); }}><FolderPlus className="size-4" /> Nouveau dossier</button>
              <button className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm" onClick={() => { setNewType('doc'); setMenuOpen(false); setNewName(''); }}><FileText className="size-4" /> Document texte IA</button>
              <button className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm" onClick={() => { setNewType('sheet'); setMenuOpen(false); setNewName(''); }}><Table2 className="size-4" /> Feuille de calcul IA</button>
            </div>
          )}
        </div>
        <Button variant="outline" onClick={runOrganize} disabled={isPending}><Sparkles className="size-4" /> Ranger par IA</Button>
        <Button variant="ghost" size="icon" aria-label="Trier"><ArrowUpDown className="size-4" /></Button>
      </div>

      {newType && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={newType === 'folder' ? 'Nom du dossier' : newType === 'doc' ? 'Nom du document' : 'Nom du tableur'} className="max-w-xs" />
          <Button onClick={submitNew} disabled={isPending || !newName.trim()}>Créer</Button>
          <Button variant="ghost" onClick={() => setNewType(null)}>Annuler</Button>
        </div>
      )}

      <nav className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
        {path.map((segment, index) => (
          <span key={`${segment}-${index}`} className="flex items-center gap-1">
            {index > 0 && <span>/</span>}
            <button className="hover:text-foreground" onClick={() => goBreadcrumb(index)}>{segment}</button>
          </span>
        ))}
      </nav>

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
            <tr>
              <th className="px-4 py-3 font-medium">Nom</th>
              <th className="hidden px-3 py-3 font-medium sm:table-cell">Modifié</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((file) => {
              const Icon = iconFor(file);
              const href = hrefFor(file);
              return (
                <tr key={file.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Icon className="size-4 text-muted-foreground" />
                      {href ? (
                        <a href={href} className="hover:underline">{file.name}</a>
                      ) : (
                        <span>{file.name}</span>
                      )}
                      {file.mimeType?.includes('folder') && (
                        <Button variant="ghost" size="sm" onClick={() => openFolder(file)}>Ouvrir</Button>
                      )}
                    </div>
                  </td>
                  <td className="text-muted-foreground hidden px-3 py-3 sm:table-cell">{file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString('fr-FR') : '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="ghost" size="icon" onClick={() => { setActionFile(file); setRenameValue(file.name); }} aria-label="Actions"><MoreVertical className="size-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => submitDelete(file)} aria-label="Supprimer"><Trash2 className="size-4" /></Button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={3} className="text-muted-foreground px-4 py-8 text-center">Aucun fichier.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {actionFile && (
        <div className="rounded-lg border p-3">
          <p className="mb-2 text-sm font-medium">Renommer {actionFile.name}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} className="max-w-xs" />
            <Button onClick={submitRename} disabled={isPending || !renameValue.trim()}><Pencil className="size-4" /> Renommer</Button>
            <Button variant="ghost" onClick={() => setActionFile(null)}>Fermer</Button>
          </div>
        </div>
      )}
    </div>
  );
}

