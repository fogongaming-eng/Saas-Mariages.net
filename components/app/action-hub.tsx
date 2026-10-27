'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
// icons removed
import { TactileDialog, TactileDialogContent, TactileDialogHeader, TactileDialogTitle, TactileDialogDescription, TactileDialogFooter, TactileDialogClose } from '@/components/ui/tactile-dialog';
import { TactileButton } from '@/components/ui/tactile-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { syncDriveFolders } from '@/lib/drive-sync';
import { cn } from '@/lib/utils';

const GRADIENTS=['linear-gradient(135deg, var(--tactile-violet), var(--tactile-cyan))','linear-gradient(135deg, var(--tactile-pink), var(--tactile-orange))','linear-gradient(135deg, var(--tactile-blue), var(--tactile-iris))'];

export function ActionHub(){
 const router=useRouter();
 const [open,setOpen]=React.useState(false);
 const [folderOpen,setFolderOpen]=React.useState(false);
 const [folderName,setFolderName]=React.useState('');
 const [syncing,setSyncing]=React.useState(false);
 const [notice,setNotice]=React.useState<string|null>(null);
 React.useEffect(()=>{const h=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;const f=t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable);if(f)return;if(e.key.toLowerCase()==='n'||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')){e.preventDefault();setOpen(true);}};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h);},[]);
 React.useEffect(()=>{if(!notice)return;const t=window.setTimeout(()=>setNotice(null),2800);return()=>window.clearTimeout(t);},[notice]);
 const createFolder=React.useCallback(()=>{const name=folderName.trim();if(!name)return;const detail={id:'client-'+Date.now(),name,variant:'light' as const,art:GRADIENTS[Math.floor(Math.random()*GRADIENTS.length)],count:'0 fichier',files:[],subfolders:[]};window.dispatchEvent(new CustomEvent('aumatly:create-client-folder',{detail}));setFolderOpen(false);setFolderName('');setOpen(false);setNotice('Dossier '+name+' cree.');},[folderName]);
 const handleSync=React.useCallback(async()=>{setSyncing(true);try{await syncDriveFolders();setNotice('Synchronisation Google Drive terminee.');}catch{setNotice('Google Drive indisponible : mode demo conserve.');}finally{setSyncing(false);setOpen(false);}},[]);
 return(<>
 <button type="button" data-testid="sidebar-plus" aria-label="+" title="Actions rapides (N ou Ctrl/Cmd+K)" onClick={()=>setOpen(true)} className={cn('flex size-9 items-center justify-center rounded-full border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] text-lg font-semibold text-[var(--tactile-soft)] transition-transform duration-160 ease-out hover:-translate-y-0.5 hover:border-[var(--tactile-violet)] hover:text-[var(--tactile-violet)] active:scale-95')}>+</button>
 <TactileDialog open={open} onOpenChange={setOpen}><TactileDialogContent accent="violet" glow><TactileDialogHeader><TactileDialogTitle>Actions rapides</TactileDialogTitle><TactileDialogDescription>Creez, synchronisez ou ouvrez un nouvel espace de travail.</TactileDialogDescription></TactileDialogHeader><div className="grid gap-3"><TactileButton variant="secondary" className="justify-start" onClick={()=>setFolderOpen(true)}><span>Nouveau dossier client</span></TactileButton><TactileButton variant="secondary" className="justify-start" loading={syncing} loadingText="Synchronisation…" onClick={handleSync}><span>Synchroniser Google Drive</span></TactileButton><TactileButton variant="secondary" className="justify-start" onClick={()=>{setOpen(false);router.push('/dashboard/modeles');}}><span>Nouveau message / Modèle</span></TactileButton></div><TactileDialogFooter><TactileDialogClose asChild><TactileButton variant="quiet">Fermer</TactileButton></TactileDialogClose></TactileDialogFooter></TactileDialogContent></TactileDialog>
 <TactileDialog open={folderOpen} onOpenChange={setFolderOpen}><TactileDialogContent accent="violet"><TactileDialogHeader><TactileDialogTitle>Nouveau dossier client</TactileDialogTitle><TactileDialogDescription>Le dossier est ajoute a la section Fichiers.</TactileDialogDescription></TactileDialogHeader><div className="space-y-2"><Label htmlFor="client-folder-name">Nom du dossier</Label><Input id="client-folder-name" value={folderName} onChange={(e)=>setFolderName(e.target.value)} placeholder="Julie & Thomas"/></div><TactileDialogFooter><TactileButton variant="quiet" onClick={()=>setFolderOpen(false)}>Annuler</TactileButton><TactileButton variant="accent" accent="violet" onClick={createFolder}>Creer</TactileButton></TactileDialogFooter></TactileDialogContent></TactileDialog>
 {notice?(<div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] px-4 py-2 text-sm text-[var(--tactile-soft)] shadow-[var(--tactile-e2)]">{notice}</div>):null}
 </>);
}
export default ActionHub;