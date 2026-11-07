import 'server-only';

import { syncAllMailboxes } from '@/lib/mailbox/run';
import { db } from '@/lib/db/drizzle';
import { purgeUnknownCalls } from '@/lib/calls/service';
import { syncAllDataTabs } from '@/lib/google/data-sync';
import { syncAllDriveIndexes } from '@/lib/drive/index-service';
import { syncAllManagedTables } from '@/lib/sheets/tables';
import { temporalClient } from '@/lib/workflows/client';

type DaemonState = {
  started: boolean;
  timer: NodeJS.Timeout | null;
  lastRunAt: number | null;
  lastError: string | null;
  lastPurgeAt?: number;
};

const globalForDaemon = globalThis as unknown as { __aumatlyDaemon?: DaemonState };

function getState(): DaemonState {
  if (!globalForDaemon.__aumatlyDaemon) {
    globalForDaemon.__aumatlyDaemon = { started: false, timer: null, lastRunAt: null, lastError: null };
  }
  return globalForDaemon.__aumatlyDaemon;
}

export function daemonStatus() {
  const state = getState();
  return { started: state.started, lastRunAt: state.lastRunAt, lastError: state.lastError };
}

async function heartbeat() {
  const state = getState();
  try {
    const client = await temporalClient().catch(() => null);
    if (!client) {
      for (const { destinationId, stats } of await syncAllMailboxes()) {
        // Passage direct (sans Temporal) : un échec reste visible dans le journal, avec son étape et sa raison.
        if (stats.error) console.warn(`Tri Gmail de fond (boîte ${destinationId}) : ${stats.error}`);
      }
    }
    // Onglets « Demandes » et « E-mails » du tableur Aumatly : remis à jour quand les données ont changé (avec ou sans
    // Temporal, qui ne s'occupe que du tri Gmail).
    await syncAllDataTabs();
    // Tableaux tenus à jour (créés après « Voulez-vous créer… ? » ou « + Nouveau tableau ») : réécrits quand leurs
    // données ont changé, au plus toutes les deux minutes par espace.
    await syncAllManagedTables().catch((error) => console.warn('Tableaux tenus à jour :', error instanceof Error ? error.message : error));
    // Index des fichiers Drive de chaque compte : tenu à jour toutes les 10 minutes (la page Fichiers relit aussi les
    // changements à son ouverture). Un échec n'empêche pas le reste du passage.
    await syncAllDriveIndexes().catch((error) => console.warn('Index Drive de fond :', error instanceof Error ? error.message : error));
    // Ménage horaire : un numéro d'appel qui ne correspond à aucune demande n'est pas gardé plus de 24 heures.
    if (!state.lastPurgeAt || Date.now() - state.lastPurgeAt > 3_600_000) {
      state.lastPurgeAt = Date.now();
      await purgeUnknownCalls(db);
    }
    state.lastRunAt = Date.now();
    state.lastError = null;
  } catch (error) {
    state.lastError = error instanceof Error ? error.message : String(error);
    console.error('Aumatly background daemon heartbeat failed:', state.lastError);
  }
}

export function startBackgroundDaemon(intervalMs = 60_000) {
  const state = getState();
  if (state.started) return state;
  state.started = true;
  // Premier battement immédiat, puis toutes les 60 secondes avec reprise sur erreur.
  void heartbeat();
  state.timer = setInterval(() => {
    void heartbeat();
  }, intervalMs);
  if (typeof state.timer.unref === 'function') state.timer.unref();
  return state;
}

export function stopBackgroundDaemon() {
  const state = getState();
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.started = false;
}
