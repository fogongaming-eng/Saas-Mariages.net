import 'server-only';

import { syncAllMailboxes } from '@/lib/mailbox/run';
import { temporalClient } from '@/lib/workflows/client';

type DaemonState = {
  started: boolean;
  timer: NodeJS.Timeout | null;
  lastRunAt: number | null;
  lastError: string | null;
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
      await syncAllMailboxes();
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
