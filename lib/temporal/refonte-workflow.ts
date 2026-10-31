import { proxyActivities } from '@temporalio/workflow';
import type * as acts from './refonte-activities';

const a = proxyActivities<typeof acts>({
  startToCloseTimeout: '15 minutes',
  heartbeatTimeout: '2 minutes',
  retry: { maximumAttempts: 1 }
});

export async function refonteAppleWorkflow(input: { mode: 'tokens' | 'files'; max: number }): Promise<string[]> {
  const res: string[] = [];
  res.push('Branche : ' + (await a.prepare()));
  const brief = await a.loadBrief();
  if (input.mode === 'tokens') {
    res.push(await a.applyTokens(brief));
    return res;
  }
  const files = await a.listTargets(input.max);
  res.push(files.length + ' fichier(s) a traiter');
  let fails = 0;
  for (const f of files) {
    let err = '';
    let ok = false;
    for (let i = 1; i <= 2 && !ok; i++) {
      try {
        await a.refactorFile(f, brief, err);
        const t = await a.typecheck(f);
        if (t.ok) { res.push('OK ' + f + ' ' + (await a.commitFile(f))); ok = true; } else err = t.log;
      } catch (e: any) { err = e?.message || 'erreur inconnue'; }
    }
    if (ok) fails = 0;
    else { await a.rollbackFile(f); res.push('ECHEC ' + f + ' : ' + err.slice(0, 160)); fails++; }
    if (fails >= 4) { res.push('ARRET : 4 echecs de suite'); break; }
  }
  return res;
}