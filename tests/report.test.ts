import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMetrics, DEFAULT_TARGETS, diagnose, evaluate, normalizeTargets, renderPlainReport, suggestTargets, type ReportLead } from '../lib/ai/report';

const period = { start: new Date('2026-10-01T00:00:00Z'), end: new Date('2026-10-31T23:59:59Z') };
const at = (day: number, hour = 9) => new Date(Date.UTC(2026, 9, day, hour));
const lead = (o: Partial<ReportLead> & { replyAfterHours?: number | null; created?: Date }): ReportLead => {
  const createdAt = o.created ?? at(5);
  const hours = o.replyAfterHours === undefined ? 1 : o.replyAfterHours;
  return { status: 'repondu', source: 'mariages_net', createdAt, updatedAt: o.updatedAt ?? at(10), firstResponseAt: hours === null ? null : new Date(createdAt.getTime() + hours * 3_600_000), followUpCount: 0, dateConflict: false, signedAmount: null, ...o };
};

test('indicateurs : réception, délais, taux de signature, relances, sources', () => {
  const leads = [
    lead({ status: 'gagne', replyAfterHours: 1, followUpCount: 1, signedAmount: 2000 }),
    lead({ status: 'gagne', replyAfterHours: 3, followUpCount: 0, signedAmount: 3000 }),
    lead({ status: 'perdu', replyAfterHours: 30, followUpCount: 2 }),
    lead({ status: 'perdu', replyAfterHours: 2, followUpCount: 0, source: 'email', dateConflict: true }),
    lead({ status: 'nouveau', replyAfterHours: null, created: at(12) }),
    lead({ status: 'gagne', created: new Date('2026-08-01T00:00:00Z'), updatedAt: new Date('2026-08-20T00:00:00Z') }), // hors période
  ];
  const m = computeMetrics(leads, period);
  assert.equal(m.received, 5);
  assert.equal(m.answered, 4);
  assert.equal(m.medianResponseHours, 2.5);
  assert.equal(m.answeredWithin2hPct, 25);
  assert.equal(m.answeredWithin24hPct, 75);
  assert.equal(m.unansweredOver24h, 1);
  assert.equal(m.won, 2);
  assert.equal(m.lost, 2);
  assert.equal(m.winRatePct, 50);
  assert.equal(m.signedTotal, 5000);
  assert.equal(m.winRateWithFollowUpPct, 50);
  assert.equal(m.winRateWithoutFollowUpPct, 50);
  assert.equal(m.dateConflicts, 1);
  assert.deepEqual(m.bySource[0], { source: 'mariages_net', received: 4, won: 2 });
});

test('aucune donnée : pas de division par zéro', () => {
  const m = computeMetrics([], period);
  assert.equal(m.received, 0);
  assert.equal(m.winRatePct, null);
  assert.equal(m.medianResponseHours, null);
  const criteria = evaluate(m, DEFAULT_TARGETS);
  assert.deepEqual(criteria.map((c) => c.status), ['inconnu', 'inconnu', 'inconnu', 'ok']);
  assert.ok(diagnose(m, criteria).fails.some((text) => /Aucune demande/.test(text)));
});

test('critères : objectifs saisis, valeurs invalides remplacées par les défauts', () => {
  assert.deepEqual(normalizeTargets(undefined), DEFAULT_TARGETS);
  assert.deepEqual(normalizeTargets({ medianResponseHours: '1', winRatePct: 150, answeredWithin24hPct: 'abc', unansweredOver24h: -3 }), { medianResponseHours: 1, answeredWithin24hPct: 95, winRatePct: 100, unansweredOver24h: 0 });
  const m = computeMetrics([lead({ status: 'gagne', replyAfterHours: 1 }), lead({ status: 'perdu', replyAfterHours: 5 })], period);
  const byKey = Object.fromEntries(evaluate(m, { ...DEFAULT_TARGETS, medianResponseHours: 2 }).map((c) => [c.key, c.status]));
  assert.deepEqual(byKey, { medianResponseHours: 'ko', answeredWithin24hPct: 'ok', winRatePct: 'ok', unansweredOver24h: 'ok' });
});

test('diagnostic : ce qui marche, ce qui ne marche pas, actions', () => {
  const leads = [
    lead({ status: 'gagne', followUpCount: 1, signedAmount: 1000 }), lead({ status: 'gagne', followUpCount: 2, signedAmount: 1000 }),
    lead({ status: 'perdu', followUpCount: 0 }), lead({ status: 'perdu', followUpCount: 0 }),
    lead({ status: 'nouveau', replyAfterHours: null, created: at(1), dateConflict: true }),
  ];
  const m = computeMetrics(leads, period);
  const d = diagnose(m, evaluate(m, DEFAULT_TARGETS));
  assert.ok(d.works.some((text) => /Les relances paient : 100 %/.test(text)));
  assert.ok(d.works.some((text) => /Meilleure source : mariages_net/.test(text)));
  assert.ok(d.fails.some((text) => /Demandes sans réponse/.test(text)));
  assert.ok(d.actions.some((text) => /en attente depuis plus de 24 h/.test(text)));
  assert.ok(d.actions.some((text) => /date déjà réservée/.test(text)));
  const report = renderPlainReport(m, evaluate(m, DEFAULT_TARGETS), d);
  assert.match(report, /Rapport du 2026-10-01 au 2026-10-31/);
  assert.match(report, /Ce qui fonctionne :/);
  assert.match(report, /Ce qui ne fonctionne pas :/);
});

test('objectifs proposés : jamais moins exigeants, bornés', () => {
  const m = computeMetrics([lead({ status: 'gagne', replyAfterHours: 4 }), lead({ status: 'perdu', replyAfterHours: 6 }), lead({ status: 'perdu', replyAfterHours: 8 })], period);
  const s = suggestTargets(m, DEFAULT_TARGETS);
  assert.ok(s.medianResponseHours <= DEFAULT_TARGETS.medianResponseHours && s.medianResponseHours >= 0.5);
  assert.ok(s.winRatePct >= DEFAULT_TARGETS.winRatePct && s.winRatePct <= 100);
  assert.equal(s.unansweredOver24h, 0);
});
