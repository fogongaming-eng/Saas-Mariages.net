// Devis au format Word (.docx) : modèle du prestataire rempli en gardant SA mise en page, ou modèle
// Aumatly par défaut. Balises entre doubles accolades : {{nom_couple}}, {{#lignes}}…{{/lignes}}…
// Bibliothèques : docxtemplater (MIT) + pizzip (MIT). Aucune macro n'est jamais exécutée ni acceptée.

import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

export const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;
const DELIMITERS = { start: '{{', end: '}}' };

/** Balises disponibles (affichées au prestataire, avec un modèle d'exemple téléchargeable). */
export const QUOTE_TAGS: { tag: string; label: string }[] = [
  { tag: 'entreprise', label: 'Nom de votre entreprise' },
  { tag: 'numero_devis', label: 'Numéro du devis' },
  { tag: 'date_devis', label: 'Date du devis' },
  { tag: 'validite', label: 'Date de fin de validité' },
  { tag: 'nom_couple', label: 'Nom du couple' },
  { tag: 'email', label: 'E-mail du couple' },
  { tag: 'telephone', label: 'Téléphone du couple' },
  { tag: 'date_evenement', label: 'Date du mariage' },
  { tag: 'lieu', label: 'Lieu' },
  { tag: 'invites', label: 'Nombre d’invités' },
  { tag: '#lignes … /lignes', label: 'Ligne de tableau répétée pour chaque prestation : {{designation}}, {{description}}, {{quantite}}, {{unite}}, {{prix_unitaire}}, {{tva}}, {{total_ligne}}' },
  { tag: 'total_ht', label: 'Total HT (avant remise)' },
  { tag: 'remise', label: 'Remise' },
  { tag: 'net_ht', label: 'Total HT après remise' },
  { tag: 'total_tva', label: 'Montant de la TVA' },
  { tag: 'total_ttc', label: 'Total TTC' },
  { tag: 'acompte', label: 'Acompte demandé' },
  { tag: 'reste_a_payer', label: 'Reste à payer' },
  { tag: 'contact', label: 'E-mail et téléphone du couple, séparés' },
  { tag: 'signature', label: 'Votre signature' },
  { tag: 'mentions', label: 'Vos mentions (SIRET, adresse, n° de TVA, conditions de paiement)' },
];

export class DocxError extends Error {}

/** Contrôle d'un fichier déposé : vrai .docx (zip + word/document.xml), sans macro, taille limitée. */
export function validateDocx(buffer: Buffer): PizZip {
  if (buffer.length === 0) throw new DocxError('Le fichier est vide.');
  if (buffer.length > MAX_TEMPLATE_BYTES) throw new DocxError('Fichier trop volumineux (5 Mo maximum).');
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new DocxError('Ce fichier n’est pas un document Word (.docx).');
  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    throw new DocxError('Ce fichier n’est pas un document Word (.docx) lisible.');
  }
  if (!zip.file('word/document.xml')) throw new DocxError('Ce fichier n’est pas un document Word (.docx).');
  if (Object.keys(zip.files).some((name) => /vbaProject\.bin$/i.test(name))) throw new DocxError('Les documents avec macros ne sont pas acceptés : enregistrez-le en .docx simple.');
  return zip;
}

/** Balises présentes dans un modèle (pour vérifier l'association avant le premier devis). */
export function inspectDocx(buffer: Buffer): string[] {
  const zip = validateDocx(buffer);
  let text: string;
  try {
    // La compilation détecte les balises mal formées, même découpées par Word en plusieurs morceaux.
    const doc = new Docxtemplater(zip, { delimiters: DELIMITERS, paragraphLoop: true, linebreaks: true, errorLogging: false });
    text = doc.getFullText();
  } catch {
    throw new DocxError('Une balise du modèle est mal écrite (accolade manquante ?). Vérifiez les {{ … }}.');
  }
  const tags = [...text.matchAll(/\{\{\s*[#/^]?\s*([\wÀ-ÿ.]+)\s*\}\}/g)].map((match) => match[1]);
  return [...new Set(tags)];
}

/** Remplit le modèle ; les balises inconnues restent vides (jamais « undefined » dans le document). */
export function fillDocx(template: Buffer, data: Record<string, unknown>): Buffer {
  const zip = validateDocx(template);
  try {
    const doc = new Docxtemplater(zip, { delimiters: DELIMITERS, paragraphLoop: true, linebreaks: true, errorLogging: false, nullGetter: () => '' });
    doc.render(data);
    return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
  } catch {
    throw new DocxError('Le modèle n’a pas pu être rempli : vérifiez ses balises {{ … }} (la boucle {{#lignes}} doit se terminer par {{/lignes}} dans la même ligne du tableau).');
  }
}

// ── Modèle Aumatly par défaut (et modèle d'exemple téléchargeable) ───────────────────────────

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
type RunStyle = { bold?: boolean; size?: number; color?: string };
const run = (text: string, style: RunStyle = {}) =>
  `<w:r><w:rPr>${style.bold ? '<w:b/>' : ''}${style.color ? `<w:color w:val="${style.color}"/>` : ''}${style.size ? `<w:sz w:val="${style.size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (content: string, opts: { align?: 'left' | 'right' | 'center'; after?: number } = {}) =>
  `<w:p><w:pPr>${opts.align ? `<w:jc w:val="${opts.align}"/>` : ''}<w:spacing w:after="${opts.after ?? 80}"/></w:pPr>${content}</w:p>`;
const cell = (content: string, width: number, opts: { fill?: string } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : ''}</w:tcPr>${content}</w:tc>`;

const COLUMNS = [3800, 1000, 1100, 1500, 700, 1500];

function linesTable(): string {
  const head = ['Prestation', 'Qté', 'Unité', 'Prix unit. HT', 'TVA', 'Total HT'];
  const headerRow = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${head.map((label, index) => cell(para(run(label, { bold: true, color: 'FFFFFF', size: 18 }), { align: index ? 'right' : 'left', after: 0 }), COLUMNS[index], { fill: '5E2450' })).join('')}</w:tr>`;
  const loopRow = `<w:tr>${[
    para(run('{{#lignes}}{{designation}}', { bold: true, size: 18 }), { after: 0 }) + para(run('{{description}}', { size: 16, color: '7A6A73' }), { after: 0 }),
    para(run('{{quantite}}', { size: 18 }), { align: 'right', after: 0 }),
    para(run('{{unite}}', { size: 18 }), { align: 'right', after: 0 }),
    para(run('{{prix_unitaire}}', { size: 18 }), { align: 'right', after: 0 }),
    para(run('{{tva}}', { size: 18 }), { align: 'right', after: 0 }),
    para(run('{{total_ligne}}{{/lignes}}', { size: 18 }), { align: 'right', after: 0 }),
  ].map((content, index) => cell(content, COLUMNS[index])).join('')}</w:tr>`;
  const borders = '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="ECE7E1"/><w:bottom w:val="single" w:sz="4" w:color="ECE7E1"/><w:insideH w:val="single" w:sz="4" w:color="ECE7E1"/></w:tblBorders>';
  return `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/>${borders}<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${COLUMNS.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${headerRow}${loopRow}</w:tbl>`;
}

function totalsLine(label: string, tag: string, strong = false, condition?: string) {
  const open = condition ? `{{#${condition}}}` : '';
  const close = condition ? `{{/${condition}}}` : '';
  return para(run(`${open}${label} : `, { size: strong ? 22 : 18, bold: strong }) + run(`{{${tag}}}${close}`, { size: strong ? 22 : 18, bold: true }), { align: 'right', after: 40 });
}

/** Modèle Aumatly : sobre, lisible, prêt à l'emploi. Sert aussi de modèle d'exemple à télécharger. */
export function defaultTemplate(): Buffer {
  const body = [
    para(run('{{entreprise}}', { bold: true, size: 32, color: '5E2450' }), { after: 40 }),
    para(run('Devis n° {{numero_devis}} · établi le {{date_devis}} · valable jusqu’au {{validite}}', { size: 18, color: '7A6A73' }), { after: 240 }),
    para(run('Pour : ', { size: 20, color: '7A6A73' }) + run('{{nom_couple}}', { bold: true, size: 20 }), { after: 20 }),
    para(run('{{contact}}', { size: 18, color: '7A6A73' }), { after: 20 }),
    para(run('Mariage du {{date_evenement}} · {{lieu}} · {{invites}} invités', { size: 18 }), { after: 240 }),
    linesTable(),
    para('', { after: 120 }),
    totalsLine('Total HT', 'total_ht'),
    totalsLine('Remise', 'remise', false, 'avec_remise'),
    totalsLine('Total HT après remise', 'net_ht', false, 'avec_remise'),
    totalsLine('TVA', 'total_tva'),
    totalsLine('Total TTC', 'total_ttc', true),
    totalsLine('Acompte à la signature', 'acompte', false, 'avec_acompte'),
    totalsLine('Reste à payer', 'reste_a_payer', false, 'avec_acompte'),
    para('', { after: 240 }),
    para(run('Bon pour accord (date et signature) :', { size: 18, color: '7A6A73' }), { after: 600 }),
    para(run('{{signature}}', { size: 18 }), { after: 360 }),
    para(run('{{mentions}}', { size: 15, color: '7A6A73' }), { after: 0 }),
  ].join('');

  const zip = new PizZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('word/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:color w:val="2A1D24"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
}

/** Texte brut d'un .docx (vérifications et aperçu). */
export function docxText(buffer: Buffer): string {
  const xml = new PizZip(buffer).file('word/document.xml')?.asText() ?? '';
  return xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
