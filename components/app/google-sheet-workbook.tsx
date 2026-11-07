'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, CloudUpload, ExternalLink, Loader2, Lock, Moon, RotateCcw, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveWorkbookAction, workbookModifiedAction } from '@/app/(app)/dashboard/tableur/workbook-actions';
import { changedSince, payloadFromSnapshot, sheetIdsOf, type UniverWorkbook } from '@/lib/google/workbook';
import '@univerjs/preset-sheets-core/lib/index.css';
import '@univerjs/preset-sheets-sort/lib/index.css';
import '@univerjs/preset-sheets-filter/lib/index.css';
import '@univerjs/preset-sheets-find-replace/lib/index.css';

type Status =
  | { kind: 'loading' }
  | { kind: 'synced'; at: string | null }
  | { kind: 'pending' }
  | { kind: 'saving' }
  | { kind: 'error'; message: string }
  | { kind: 'conflict'; message: string }
  | { kind: 'stale' }
  | { kind: 'readonly'; name: string };

// Minimal de l'API Univer utilisé ici (chargée à la demande, jamais côté serveur).
type FWorksheet = {
  getSheetId(): string; getLastRow(): number; getLastColumn(): number;
  getRange(row: number, column: number, rows: number, columns: number): { getFormulas(): string[][] };
  setCustomMetadata(custom: Record<string, unknown> | undefined): unknown;
  getCustomMetadata(): Record<string, unknown> | undefined;
};
type FWorkbook = { save(): unknown; getSheets(): FWorksheet[]; getSheetBySheetId(id: string): FWorksheet | null; getActiveSheet(): FWorksheet | null };
type CommandEvent = { id: string; type: number; params?: unknown; options?: { onlyLocal?: boolean; fromChangeset?: boolean }; cancel?: boolean };
type UniverApi = {
  getActiveWorkbook(): FWorkbook | null;
  addEvent(event: string, callback: (event: CommandEvent) => void): { dispose(): void };
  Event: { CommandExecuted: string; BeforeCommandExecute: string };
  toggleDarkMode(dark: boolean): void;
};

const SAVE_DELAY_MS = 1200;
// Vérifie toutes les 20 secondes si le tableur a changé dans Google (autre appareil, collaborateur, mise à jour d'Aumatly).
const WATCH_MS = 20_000;
const MUTATION = 2;
// Changements qui ne modifient pas le contenu du tableur (onglet affiché, zoom, calcul des formules) : rien à enregistrer.
const VIEW_ONLY = /set-worksheet-active|set-zoom-ratio|set-worksheet-custom-metadata|^formula\./;
// Ouverture de l'éditeur de cellule (saisie, double-clic, F2) et hauteurs recalculées à l'affichage.
const OPENS_EDITOR = /^sheet\.operation\.set-cell-edit-visible(-f)?$/;
const AUTO_LAYOUT = /auto-height/;

// Affichage sombre par défaut (charte d'Aumatly) ; « Couleurs réelles » montre les couleurs exactes de Google Sheets.
const THEME_KEY = 'aumatly.tableur.clair';
const readLight = () => { try { return window.localStorage.getItem(THEME_KEY) === '1'; } catch { return false; } };

const time = (iso: string | null) => iso ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : null;

/**
 * Tableur Google ouvert dans Aumatly, avec la palette d'outils d'un vrai tableur (mise en forme, formules, tri, filtre,
 * recherche, onglets). Chaque modification est enregistrée dans Google Sheets peu après, sans bouton à chercher.
 */
export function GoogleSheetWorkbook({ initial, spreadsheetId, revision, url, truncated = false, managedSheetIds = [] }: {
  initial: UniverWorkbook;
  spreadsheetId: string;
  revision: string | null;
  url: string;
  truncated?: boolean;
  /** Onglets remplis automatiquement par Aumatly (Demandes, E-mails) : en lecture seule ici. */
  managedSheetIds?: number[];
}) {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const managedNames = managedSheetIds.flatMap((id) => initial.sheets[`g${id}`]?.name ? [initial.sheets[`g${id}`]!.name!] : []);
  // Onglets Google ouverts ici : seuls ceux-là peuvent être supprimés depuis Aumatly.
  const known = useRef<Set<number>>(new Set(sheetIdsOf(initial)));
  const api = useRef<UniverApi | null>(null);
  const revisionRef = useRef(revision);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const again = useRef(false);
  const quiet = useRef(true);
  // Des modifications d'ici ne sont pas encore dans Google (en attente, en cours, ou refusées) : jamais de rechargement auto.
  const dirty = useRef(false);
  const readonlyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Contenu tel qu'il est dans Google Sheets : rien n'est envoyé tant que le classeur affiché n'en diffère pas.
  const lastSaved = useRef<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [light, setLight] = useState(false);

  const currentPayload = useCallback((workbook: FWorkbook) => {
    const snapshot = workbook.save() as UniverWorkbook;
    const formulas: Record<string, string[][]> = {};
    for (const sheet of workbook.getSheets()) {
      const rows = Math.min(sheet.getLastRow() + 1, 1000);
      const columns = Math.min(sheet.getLastColumn() + 1, 52);
      if (rows > 0 && columns > 0) formulas[sheet.getSheetId()] = sheet.getRange(0, 0, rows, columns).getFormulas();
    }
    return payloadFromSnapshot(snapshot, formulas, spreadsheetId, revisionRef.current, [...known.current]);
  }, [spreadsheetId]);

  const save = useCallback(async () => {
    const univerAPI = api.current;
    const workbook = univerAPI?.getActiveWorkbook();
    if (!workbook) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (saving.current) { again.current = true; return; }
    const payload = currentPayload(workbook);
    const fingerprint = JSON.stringify(payload.sheets);
    // Sélection, défilement, recalcul : le contenu n'a pas changé, il n'y a rien à écrire dans Google Sheets.
    if (fingerprint === lastSaved.current) {
      dirty.current = false;
      setStatus((current) => current.kind === 'pending' ? { kind: 'synced', at: null } : current);
      return;
    }
    saving.current = true;
    setStatus({ kind: 'saving' });
    try {
      const result = await saveWorkbookAction(payload);
      if (result.ok) {
        revisionRef.current = result.revision;
        // Nouveaux onglets : leur identifiant Google est retenu, pour ne pas les recréer au prochain enregistrement.
        quiet.current = true;
        for (const saved of result.sheets) {
          known.current.add(saved.sheetId);
          const sheet = workbook.getSheetBySheetId(saved.key);
          sheet?.setCustomMetadata({ ...(sheet.getCustomMetadata() ?? {}), googleSheetId: saved.sheetId, usedRows: saved.rows, usedColumns: saved.columns });
        }
        quiet.current = false;
        lastSaved.current = again.current ? fingerprint : JSON.stringify(currentPayload(workbook).sheets);
        dirty.current = again.current;
        setStatus(again.current ? { kind: 'pending' } : { kind: 'synced', at: result.savedAt });
      } else {
        setStatus(result.conflict ? { kind: 'conflict', message: result.error } : { kind: 'error', message: result.error });
        again.current = false;
      }
    } catch {
      setStatus({ kind: 'error', message: 'Connexion interrompue : vos modifications restent affichées. Réessayez.' });
      again.current = false;
    } finally {
      saving.current = false;
      if (again.current) {
        again.current = false;
        timer.current = setTimeout(() => { void save(); }, SAVE_DELAY_MS);
      }
    }
  }, [currentPayload]);

  useEffect(() => {
    let disposed = false;
    let listener: { dispose(): void } | null = null;
    let guard: { dispose(): void } | null = null;
    let univer: { dispose(): void } | null = null;
    (async () => {
      const [presets, core, coreFr, sort, sortFr, filter, filterFr, find, findFr] = await Promise.all([
        import('@univerjs/presets'),
        import('@univerjs/preset-sheets-core'),
        import('@univerjs/preset-sheets-core/locales/fr-FR'),
        import('@univerjs/preset-sheets-sort'),
        import('@univerjs/preset-sheets-sort/locales/fr-FR'),
        import('@univerjs/preset-sheets-filter'),
        import('@univerjs/preset-sheets-filter/locales/fr-FR'),
        import('@univerjs/preset-sheets-find-replace'),
        import('@univerjs/preset-sheets-find-replace/locales/fr-FR'),
      ]);
      if (disposed || !container.current) return;
      const created = presets.createUniver({
        locale: presets.LocaleType.FR_FR,
        locales: { [presets.LocaleType.FR_FR]: presets.mergeLocales(coreFr.default, sortFr.default, filterFr.default, findFr.default) },
        darkMode: !readLight(),
        presets: [
          core.UniverSheetsCorePreset({ container: container.current, header: true, toolbar: true, formulaBar: true, footer: { sheetBar: true, statisticBar: true, menus: true, zoomSlider: false } }),
          sort.UniverSheetsSortPreset(),
          filter.UniverSheetsFilterPreset(),
          find.UniverSheetsFindReplacePreset(),
        ],
      });
      univer = created.univer;
      const univerAPI = created.univerAPI as unknown as UniverApi & { createWorkbook(data: unknown): unknown };
      univerAPI.createWorkbook(initial);
      api.current = univerAPI;
      // Onglets remplis par Aumatly : consultables, mais rien ne s'y modifie ici (ils seraient réécrits à la mise à jour
      // suivante). Toute modification visant l'un d'eux est arrêtée avant de s'appliquer, et le prestataire est prévenu.
      const managedKeys = new Set(managedSheetIds.map((id) => `g${id}`));
      if (managedKeys.size) {
        guard = univerAPI.addEvent(univerAPI.Event.BeforeCommandExecute, (event) => {
          if (quiet.current) return;
          const params = event.params as { subUnitId?: unknown; visible?: unknown } | undefined;
          const target = typeof params?.subUnitId === 'string' ? params.subUnitId : univerAPI.getActiveWorkbook()?.getActiveSheet()?.getSheetId();
          if (!target || !managedKeys.has(target)) return;
          const edits = event.type === MUTATION
            ? !event.options?.onlyLocal && !event.options?.fromChangeset && !VIEW_ONLY.test(event.id) && !AUTO_LAYOUT.test(event.id)
            : OPENS_EDITOR.test(event.id) && params?.visible !== false;
          if (!edits) return;
          event.cancel = true;
          setStatus({ kind: 'readonly', name: initial.sheets[target]?.name ?? 'Cet onglet' });
          if (readonlyTimer.current) clearTimeout(readonlyTimer.current);
          readonlyTimer.current = setTimeout(() => setStatus((current) => current.kind === 'readonly' ? { kind: 'synced', at: null } : current), 5000);
        });
      }
      // Version relue avec ce contenu (après « Remplir avec mes demandes », par exemple) : c'est elle qui fait foi.
      revisionRef.current = revision;
      const opened = univerAPI.getActiveWorkbook();
      if (opened) lastSaved.current = JSON.stringify(currentPayload(opened).sheets);
      listener = univerAPI.addEvent(univerAPI.Event.CommandExecuted, (event) => {
        if (quiet.current || event.type !== MUTATION || event.options?.onlyLocal || event.options?.fromChangeset || VIEW_ONLY.test(event.id)) return;
        dirty.current = true;
        setStatus((current) => current.kind === 'conflict' ? current : { kind: 'pending' });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { void save(); }, SAVE_DELAY_MS);
      });
      // Les calculs de formules du chargement ne comptent pas comme des modifications.
      setTimeout(() => { quiet.current = false; }, 400);
      setLight(readLight());
      setStatus({ kind: 'synced', at: null });
    })().catch(() => {
      if (!disposed) setStatus({ kind: 'error', message: 'Le tableur n’a pas pu s’afficher. Rechargez la page, ou ouvrez-le dans Google Sheets.' });
    });
    return () => {
      disposed = true;
      if (timer.current) clearTimeout(timer.current);
      listener?.dispose();
      guard?.dispose();
      if (readonlyTimer.current) clearTimeout(readonlyTimer.current);
      // Univer owns a React root inside this component. Defer its synchronous unmount until
      // React has finished the parent effect cleanup/commit.
      if (univer) queueMicrotask(() => univer?.dispose());
      api.current = null;
    };
  }, [initial, revision, save, currentPayload, managedSheetIds]);

  // Le tableur a changé dans Google : rechargé aussitôt s'il n'y a rien en cours ici, sinon le prestataire choisit.
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      // Sans repère de version (tableur d'essai), rien à comparer.
      if (stopped || !revisionRef.current || document.visibilityState !== 'visible' || saving.current) return;
      const modified = await workbookModifiedAction(spreadsheetId).catch(() => null);
      if (stopped || !changedSince(modified, revisionRef.current)) return;
      if (dirty.current || timer.current || saving.current) { setStatus((current) => current.kind === 'conflict' ? current : { kind: 'stale' }); return; }
      router.refresh();
    };
    const interval = setInterval(() => { void check(); }, WATCH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); };
  }, [spreadsheetId, router]);

  // Cmd/Ctrl+S enregistre tout de suite ; quitter la page avant l'enregistrement demande confirmation.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (dirty.current || timer.current || saving.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('beforeunload', onLeave); };
  }, [save]);

  return (
    <section className="space-y-3" aria-label="Tableur">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
          {status.kind === 'loading' && <><Loader2 className="size-4 animate-spin" aria-hidden /> Ouverture du tableur…</>}
          {status.kind === 'synced' && <><Check className="text-success size-4" aria-hidden /> {status.at ? `Enregistré dans Google Sheets à ${time(status.at)}` : 'À jour avec Google Sheets'}</>}
          {status.kind === 'pending' && <><CloudUpload className="size-4" aria-hidden /> Modifications en cours d’enregistrement…</>}
          {status.kind === 'saving' && <><Loader2 className="size-4 animate-spin" aria-hidden /> Enregistrement dans Google Sheets…</>}
          {(status.kind === 'error' || status.kind === 'conflict') && <span className="text-warning flex min-w-0 items-center gap-2"><AlertTriangle className="size-4 shrink-0" aria-hidden /> {status.message}</span>}
          {status.kind === 'readonly' && <span className="flex min-w-0 items-center gap-2"><Lock className="size-4 shrink-0" aria-hidden /> « {status.name} » est rempli automatiquement par Aumatly : il ne se modifie pas ici.</span>}
          {status.kind === 'stale' && <span className="text-warning flex min-w-0 items-center gap-2"><AlertTriangle className="size-4 shrink-0" aria-hidden /> Ce tableur vient de changer dans Google Sheets.</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {status.kind === 'error' && <Button type="button" size="sm" variant="outline" onClick={() => void save()}><RotateCcw /> Réessayer</Button>}
          {(status.kind === 'conflict' || status.kind === 'stale') && <Button type="button" size="sm" variant="outline" onClick={() => window.location.reload()}><RotateCcw /> Recharger</Button>}
          <Button
            type="button" size="sm" variant="ghost" aria-pressed={light}
            onClick={() => {
              const next = !light;
              setLight(next);
              api.current?.toggleDarkMode(!next);
              try { window.localStorage.setItem(THEME_KEY, next ? '1' : '0'); } catch { /* préférence non retenue */ }
            }}
          >
            {light ? <Moon /> : <Sun />} {light ? 'Affichage sombre' : 'Couleurs réelles'}
          </Button>
          <Button asChild size="sm" variant="outline"><a href={url} target="_blank" rel="noreferrer">Ouvrir dans Google Sheets <ExternalLink /></a></Button>
        </div>
      </div>
      {managedNames.length > 0 && (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {managedNames.map((name) => `« ${name} »`).join(' et ')} {managedNames.length > 1 ? 'sont remplis' : 'est rempli'} automatiquement par Aumatly à chaque nouvel e-mail, en lecture seule ici. Les autres onglets se modifient librement.
          </span>
        </p>
      )}
      {truncated && (
        <p className="bg-warning/10 rounded-lg px-4 py-2 text-sm">
          Ce tableur est très grand : Aumatly en ouvre les 1 000 premières lignes et 52 premières colonnes (20 onglets au plus). Le reste n’est pas modifié ; ouvrez-le dans Google Sheets pour y accéder.
        </p>
      )}
      <div ref={container} className="h-[72dvh] min-h-[480px] w-full overflow-hidden rounded-xl border" data-testid="tableur-univer" />
    </section>
  );
}
