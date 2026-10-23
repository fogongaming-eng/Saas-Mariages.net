import assert from 'node:assert/strict';
import test from 'node:test';
import { renderCsv } from '@/lib/export/csv';

test('encode les cellules CSV avec séparateur, guillemets et retours à la ligne', () => {
  assert.equal(renderCsv(['Nom'], [['A;B "C"\nD']]), '"Nom"\r\n"A;B ""C""\nD"');
});

test('neutralise les formules tableur sans altérer les nombres', () => {
  const csv = renderCsv(
    ['Texte', 'Nombre'],
    [['  =HYPERLINK("https://example.test")', -125]],
  );
  assert.equal(csv, '"Texte";"Nombre"\r\n"\'  =HYPERLINK(""https://example.test"")";-125');
});
