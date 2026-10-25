import { test } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import { DocxError, defaultTemplate, docxText, fillDocx, inspectDocx, validateDocx } from '../lib/quotes/docx';

const data = {
  entreprise: 'Atelier Lumière', numero_devis: 'D-2026-0001', date_devis: '24 octobre 2026', validite: '23 novembre 2026',
  nom_couple: 'Léa & Thomas', email: 'lea@exemple.fr', telephone: '+33 6 12 34 56 78', date_evenement: '14 juin 2027', lieu: 'Lyon', invites: 120,
  lignes: [
    { designation: 'Formule Signature', description: 'Journée complète', quantite: '1', unite: 'forfait', prix_unitaire: '2 400,00 €', tva: '20 %', total_ligne: '2 400,00 €' },
    { designation: 'Album 30×30', description: '', quantite: '2', unite: 'unité', prix_unitaire: '150,00 €', tva: '20 %', total_ligne: '300,00 €' },
  ],
  total_ht: '2 700,00 €', avec_remise: false, remise: '', net_ht: '2 700,00 €', total_tva: '540,00 €', total_ttc: '3 240,00 €',
  avec_acompte: true, acompte: '972,00 €', reste_a_payer: '2 268,00 €', signature: 'Camille Martin',
};

test('modèle Aumatly : balises reconnues, document rempli, une ligne par prestation', () => {
  const template = defaultTemplate();
  const tags = inspectDocx(template);
  for (const tag of ['nom_couple', 'numero_devis', 'lignes', 'total_ttc', 'acompte']) assert.ok(tags.includes(tag), tag);
  const filled = fillDocx(template, data);
  const text = docxText(filled);
  assert.match(text, /Léa & Thomas/);
  assert.match(text, /Formule Signature/);
  assert.match(text, /Album 30×30/);
  assert.match(text, /3 240,00 €/);
  assert.match(text, /Acompte à la signature : 972,00 €/);
  assert.doesNotMatch(text, /Remise :/, 'pas de remise : ligne masquée');
  assert.doesNotMatch(text, /\{\{|\}\}|undefined/, 'aucune balise ni « undefined » restant');
});

test('modèle du prestataire : sa mise en page est conservée, balises inconnues laissées vides', () => {
  const zip = new PizZip(defaultTemplate());
  const xml = zip.file('word/document.xml')!.asText().replace('{{entreprise}}', '{{entreprise}} — {{balise_inconnue}}');
  zip.file('word/document.xml', xml);
  zip.file('word/media/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const custom = zip.generate({ type: 'nodebuffer' }) as Buffer;
  const filled = fillDocx(custom, data);
  assert.ok(new PizZip(filled).file('word/media/logo.png'), 'images et fichiers du modèle conservés');
  assert.match(docxText(filled), /Atelier Lumière — \n?/);
  assert.doesNotMatch(docxText(filled), /undefined/);
});

test('fichiers refusés : pas un .docx, vide, trop gros, avec macros, balise mal écrite', () => {
  assert.throws(() => validateDocx(Buffer.from('bonjour')), DocxError);
  assert.throws(() => validateDocx(Buffer.alloc(0)), DocxError);
  assert.throws(() => validateDocx(Buffer.concat([Buffer.from([0x50, 0x4b]), Buffer.alloc(5 * 1024 * 1024)])), DocxError);
  const macro = new PizZip(defaultTemplate());
  macro.file('word/vbaProject.bin', 'x');
  assert.throws(() => validateDocx(macro.generate({ type: 'nodebuffer' }) as Buffer), /macros/);
  const broken = new PizZip(defaultTemplate());
  broken.file('word/document.xml', broken.file('word/document.xml')!.asText().replace('{{nom_couple}}', '{{nom_couple'));
  assert.throws(() => inspectDocx(broken.generate({ type: 'nodebuffer' }) as Buffer), DocxError);
});
