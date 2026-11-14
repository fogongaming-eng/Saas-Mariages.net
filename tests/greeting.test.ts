import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY_WORDS, greetingText, greetingWord } from '@/lib/greeting/words';
import { wordOffset, wordPixels } from '@/lib/greeting/dot-font';
import { GREETING_COOKIE, greetingMode } from '@/lib/greeting/mode';

const at = (iso: string) => new Date(iso);
const yesterday = (iso: string) => new Date(Date.parse(iso) - 86_400_000);

test('salutation : « Bienvenue » au premier passage d’un compte neuf, à toute heure', () => {
  for (const iso of ['2026-11-14T08:00:00Z', '2026-11-14T19:00:00Z']) {
    assert.equal(greetingWord({ now: at(iso), firstVisit: true, accountNew: true, lastVisit: null }), 'Bienvenue');
  }
});

test('salutation : un ancien compte sur un nouveau navigateur reçoit le mot de l’heure', () => {
  assert.equal(greetingWord({ now: at('2026-11-14T08:00:00Z'), firstVisit: true, accountNew: false, lastVisit: null }), 'Bonjour');
});

test('salutation : « Bon retour » après sept jours sans visite', () => {
  const now = at('2026-11-14T08:00:00Z');
  assert.equal(greetingWord({ now, firstVisit: false, accountNew: false, lastVisit: new Date(Date.parse('2026-11-14T08:00:00Z') - 8 * 86_400_000) }), 'Bon retour');
  assert.equal(greetingWord({ now, firstVisit: false, accountNew: false, lastVisit: new Date(Date.parse('2026-11-14T08:00:00Z') - 6 * 86_400_000) }), 'Bonjour');
});

test('salutation : selon l’heure de Paris, et le même mot toute la journée', () => {
  const base = { firstVisit: false, accountNew: false };
  assert.equal(greetingWord({ ...base, now: at('2026-11-14T08:00:00Z'), lastVisit: yesterday('2026-11-14T08:00:00Z') }), 'Bonjour', '9 h à Paris');
  assert.equal(greetingWord({ ...base, now: at('2026-11-14T19:00:00Z'), lastVisit: yesterday('2026-11-14T19:00:00Z') }), 'Bonsoir', '20 h à Paris');
  assert.equal(greetingWord({ ...base, now: at('2026-11-14T02:00:00Z'), lastVisit: yesterday('2026-11-14T02:00:00Z') }), 'Bonsoir', '3 h à Paris');
  const afternoon = greetingWord({ ...base, now: at('2026-11-14T13:00:00Z'), lastVisit: yesterday('2026-11-14T13:00:00Z') });
  assert.ok((DAY_WORDS as readonly string[]).includes(afternoon), afternoon);
  assert.equal(greetingWord({ ...base, now: at('2026-11-14T16:30:00Z'), lastVisit: yesterday('2026-11-14T16:30:00Z') }), afternoon, 'même mot à 17 h 30');
  const words = new Set(Array.from({ length: 8 }, (_, day) => greetingWord({ ...base, now: at(`2026-11-${String(14 + day).padStart(2, '0')}T13:00:00Z`), lastVisit: null })));
  assert.ok(words.size > 1, 'le mot de la journée change d’un jour à l’autre');
});

test('salutation en texte : le mot et le prénom', () => {
  assert.equal(greetingText('Bonjour', 'Camille'), 'Bonjour, Camille');
  assert.equal(greetingText('Bienvenue', null), 'Bienvenue');
});

test('police de points : sept lignes, une colonne entre deux lettres, trois autour d’une espace', () => {
  assert.equal(wordPixels('Bonjour').width, 31);
  assert.equal(wordPixels('Bienvenue').width, 42);
  assert.equal(wordPixels('Bon retour').width, 43);
  assert.equal(wordPixels('404').width, 14);
  const i = wordPixels('i').cells.map(([column, row]) => `${column},${row}`);
  assert.ok(i.includes('0,0') && !i.includes('0,1') && i.includes('0,6'), 'le point du i, puis sa jambe');
  for (const word of ['Bienvenue', 'Bon retour', ...DAY_WORDS, 'Bonsoir', '404']) {
    const { width, cells } = wordPixels(word);
    assert.ok(cells.length > 0, word);
    assert.ok(cells.every(([column, row]) => column >= 0 && column < width && row >= 0 && row <= 6), `${word} reste dans sa grille`);
    assert.equal(new Set(cells.map(([column, row]) => `${column},${row}`)).size, cells.length, `${word} sans case en double`);
  }
  assert.throws(() => wordPixels('Ω'), /Ω/);
});

test('placement : centré, jamais sur la première ni la dernière colonne', () => {
  assert.equal(wordOffset(42, 49), 3);
  assert.ok(wordOffset(43, 48) >= 1);
  assert.equal(wordOffset(47, 48), 1, 'trop large : collé après la première colonne');
});

test('réglage « Salutation » : trois choix, le calendrier par défaut', () => {
  assert.equal(GREETING_COOKIE, 'aumatly_salutation');
  assert.equal(greetingMode('texte'), 'texte');
  assert.equal(greetingMode('aucune'), 'aucune');
  assert.equal(greetingMode('calendrier'), 'calendrier');
  assert.equal(greetingMode(undefined), 'calendrier');
  assert.equal(greetingMode(''), 'calendrier');
  assert.equal(greetingMode('TEXTE'), 'calendrier', 'une valeur inconnue revient au réglage par défaut');
});
