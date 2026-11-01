// Tableur intégré : conversion entre Google Sheets et le classeur affiché dans Aumatly (Univer).
// Valeurs, formules et mise en forme font l'aller-retour ; rien n'est inventé ni perdu dans la zone affichée.
// Fichier sans dépendance serveur ni navigateur : testé seul, utilisé par la page, le composant et l'enregistrement.
import { z } from 'zod';

/** Zone ouverte dans Aumatly : au-delà, la feuille reste intacte dans Google Sheets (lien « Ouvrir dans Google Sheets »). */
export const WORKBOOK_LIMITS = { rows: 1000, columns: 52, sheets: 20, cells: 60_000 } as const;

// Énumérations d'Univer (valeurs stables de @univerjs/core), recopiées pour ne pas charger Univer côté serveur.
const ALIGN_H = { LEFT: 1, CENTER: 2, RIGHT: 3, JUSTIFIED: 4 } as const;
const ALIGN_V = { TOP: 1, MIDDLE: 2, BOTTOM: 3 } as const;
const WRAP = { OVERFLOW: 1, CLIP: 2, WRAP: 3 } as const;
const BORDER = {
  NONE: 0, THIN: 1, HAIR: 2, DOTTED: 3, DASHED: 4, DASH_DOT: 5, DASH_DOT_DOT: 6, DOUBLE: 7, MEDIUM: 8,
  MEDIUM_DASHED: 9, MEDIUM_DASH_DOT: 10, MEDIUM_DASH_DOT_DOT: 11, SLANT_DASH_DOT: 12, THICK: 13,
} as const;
export const VALUE_TYPE = { STRING: 1, NUMBER: 2, BOOLEAN: 3, FORCE_STRING: 4 } as const;

// Couleur de texte par défaut d'Univer (gris 900 de son thème).
const UNIVER_DEFAULT_TEXT = '#1b1c1f';

// Tailles par défaut de Google Sheets : seules les lignes et colonnes redimensionnées sont transmises.
const GOOGLE_ROW_HEIGHT = 21;
const GOOGLE_COLUMN_WIDTH = 100;

// ── Google Sheets (sous-ensemble utilisé) ─────────────────────────────────────────────────────

export type GoogleColor = { red?: number; green?: number; blue?: number; alpha?: number };
type GoogleColorStyle = { rgbColor?: GoogleColor; themeColor?: string };
type GoogleBorder = { style?: string; colorStyle?: GoogleColorStyle; color?: GoogleColor };
export type GoogleCellFormat = {
  numberFormat?: { type?: string; pattern?: string };
  backgroundColorStyle?: GoogleColorStyle;
  backgroundColor?: GoogleColor;
  borders?: { top?: GoogleBorder; bottom?: GoogleBorder; left?: GoogleBorder; right?: GoogleBorder };
  horizontalAlignment?: string;
  verticalAlignment?: string;
  wrapStrategy?: string;
  textRotation?: { angle?: number; vertical?: boolean };
  textFormat?: {
    foregroundColorStyle?: GoogleColorStyle; foregroundColor?: GoogleColor; fontFamily?: string; fontSize?: number;
    bold?: boolean; italic?: boolean; strikethrough?: boolean; underline?: boolean;
  };
};
export type GoogleValue = { stringValue?: string; numberValue?: number; boolValue?: boolean; formulaValue?: string; errorValue?: { type?: string } };
export type GoogleCellData = { userEnteredValue?: GoogleValue; effectiveValue?: GoogleValue; formattedValue?: string; userEnteredFormat?: GoogleCellFormat };
export type GoogleGridRange = { sheetId?: number; startRowIndex?: number; endRowIndex?: number; startColumnIndex?: number; endColumnIndex?: number };
export type GoogleSheetProperties = {
  sheetId: number; title: string; index?: number; hidden?: boolean;
  gridProperties?: { rowCount?: number; columnCount?: number; frozenRowCount?: number; frozenColumnCount?: number };
  tabColorStyle?: GoogleColorStyle;
};
export type GoogleSheet = {
  properties: GoogleSheetProperties;
  data?: {
    startRow?: number; startColumn?: number;
    rowData?: { values?: GoogleCellData[] }[];
    rowMetadata?: { pixelSize?: number }[];
    columnMetadata?: { pixelSize?: number }[];
  }[];
  merges?: GoogleGridRange[];
};
export type GoogleSpreadsheet = { spreadsheetId: string; properties?: { title?: string }; sheets?: GoogleSheet[] };

// ── Classeur Univer (sous-ensemble sérialisable) ──────────────────────────────────────────────

type Bit = 0 | 1;
type UniverColor = { rgb?: string | null } | null;
type UniverBorder = { s: number; cl: { rgb?: string | null } } | null;
export type UniverStyle = {
  ff?: string | null; fs?: number; it?: Bit; bl?: Bit; ul?: { s: Bit } | null; st?: { s: Bit } | null;
  cl?: UniverColor; bg?: UniverColor;
  bd?: { t?: UniverBorder; r?: UniverBorder; b?: UniverBorder; l?: UniverBorder } | null;
  ht?: number | null; vt?: number | null; tb?: number | null;
  tr?: { a: number; v?: Bit } | null;
  n?: { pattern: string } | null;
};
export type UniverCell = { v?: string | number | boolean | null; t?: number | null; f?: string | null; si?: string | null; s?: UniverStyle | string | null; p?: unknown };
export type UniverSheet = {
  id: string; name: string; tabColor?: string; hidden?: Bit;
  rowCount: number; columnCount: number;
  defaultRowHeight?: number; defaultColumnWidth?: number;
  freeze?: { xSplit: number; ySplit: number; startRow: number; startColumn: number };
  mergeData?: { startRow: number; endRow: number; startColumn: number; endColumn: number }[];
  cellData: Record<number, Record<number, UniverCell>>;
  rowData?: Record<number, { h?: number }>;
  columnData?: Record<number, { w?: number }>;
  /** Repères de l'aller-retour : onglet Google d'origine et zone remplie à l'ouverture (à effacer si vidée). */
  custom?: { googleSheetId?: number; usedRows?: number; usedColumns?: number };
};
export type UniverWorkbook = {
  id: string; name: string; appVersion: string; locale: string;
  styles: Record<string, UniverStyle | null>;
  sheetOrder: string[];
  sheets: Record<string, UniverSheet>;
  custom?: { spreadsheetId: string; truncated?: boolean };
};

// ── Couleurs ──────────────────────────────────────────────────────────────────────────────────

// Couleurs du thème Google par défaut (un tableur peut en changer : elles restent une approximation fidèle).
const THEME_COLORS: Record<string, string> = {
  TEXT: '#000000', BACKGROUND: '#ffffff', ACCENT1: '#4285f4', ACCENT2: '#ea4335', ACCENT3: '#fbbc04',
  ACCENT4: '#34a853', ACCENT5: '#ff6d01', ACCENT6: '#46bdc6', LINK: '#1155cc',
};

export function googleColorToHex(color?: GoogleColor | null): string | null {
  if (!color) return null;
  const channel = (value?: number) => Math.round(Math.max(0, Math.min(1, value ?? 0)) * 255).toString(16).padStart(2, '0');
  return `#${channel(color.red)}${channel(color.green)}${channel(color.blue)}`;
}

function colorOf(style?: GoogleColorStyle, legacy?: GoogleColor): string | null {
  if (style?.rgbColor) return googleColorToHex(style.rgbColor);
  if (style?.themeColor) return THEME_COLORS[style.themeColor] ?? null;
  return legacy ? googleColorToHex(legacy) : null;
}

/** « #rgb », « #rrggbb » ou « rgb(…) » vers la couleur Google ; null si illisible. */
export function cssToGoogleColor(value?: string | null): GoogleColor | null {
  if (!value) return null;
  const text = value.trim().toLowerCase();
  let rgb: number[] | null = null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex) {
    const digits = hex[1]!.length === 3 ? hex[1]!.split('').map((d) => d + d).join('') : hex[1]!;
    rgb = [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16));
  }
  const fn = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(text);
  if (fn) rgb = [fn[1], fn[2], fn[3]].map((d) => Math.min(255, Number(d)));
  if (!rgb) return null;
  return { red: rgb[0]! / 255, green: rgb[1]! / 255, blue: rgb[2]! / 255 };
}

// ── Formats ───────────────────────────────────────────────────────────────────────────────────

const DEFAULT_PATTERNS: Record<string, string> = {
  DATE: 'dd/mm/yyyy', TIME: 'hh:mm', DATE_TIME: 'dd/mm/yyyy hh:mm', PERCENT: '0.00%', CURRENCY: '#,##0.00 €', SCIENTIFIC: '0.00E+00',
};

/** Type Google déduit d'un motif de format (Google exige un type avec le motif). */
export function numberFormatType(pattern: string): string {
  const bare = pattern.replace(/"[^"]*"|\\./g, '');
  const date = /[dy]/i.test(bare) || /m{3,}/i.test(bare);
  const time = /h/i.test(bare) || /s/i.test(bare.replace(/\[[^\]]*\]/g, ''));
  if (date && time) return 'DATE_TIME';
  if (date) return 'DATE';
  if (time) return 'TIME';
  if (bare.includes('%')) return 'PERCENT';
  if (/E[+-]/i.test(bare)) return 'SCIENTIFIC';
  if (/[€$£¥]/.test(pattern)) return 'CURRENCY';
  if (pattern.trim() === '@') return 'TEXT';
  return 'NUMBER';
}

const BORDER_FROM_GOOGLE: Record<string, number> = {
  DOTTED: BORDER.DOTTED, DASHED: BORDER.DASHED, SOLID: BORDER.THIN, SOLID_MEDIUM: BORDER.MEDIUM, SOLID_THICK: BORDER.THICK, DOUBLE: BORDER.DOUBLE,
};

function borderToGoogle(style: number): string {
  switch (style) {
    case BORDER.NONE: return 'NONE';
    case BORDER.DOTTED: return 'DOTTED';
    case BORDER.DASHED: case BORDER.DASH_DOT: case BORDER.DASH_DOT_DOT: case BORDER.SLANT_DASH_DOT: return 'DASHED';
    case BORDER.DOUBLE: return 'DOUBLE';
    case BORDER.MEDIUM: return 'SOLID_MEDIUM';
    case BORDER.MEDIUM_DASHED: case BORDER.MEDIUM_DASH_DOT: case BORDER.MEDIUM_DASH_DOT_DOT: return 'DASHED';
    case BORDER.THICK: return 'SOLID_THICK';
    default: return 'SOLID';
  }
}

/** Mise en forme Google (saisie par l'utilisateur) vers le style Univer ; null si la cellule n'a rien de particulier. */
export function styleFromGoogle(format?: GoogleCellFormat): UniverStyle | null {
  if (!format) return null;
  const style: UniverStyle = {};
  const text = format.textFormat;
  if (text) {
    if (text.bold) style.bl = 1;
    if (text.italic) style.it = 1;
    if (text.underline) style.ul = { s: 1 };
    if (text.strikethrough) style.st = { s: 1 };
    if (text.fontSize) style.fs = text.fontSize;
    if (text.fontFamily) style.ff = text.fontFamily;
    const color = colorOf(text.foregroundColorStyle, text.foregroundColor);
    if (color && color !== '#000000') style.cl = { rgb: color };
  }
  const background = colorOf(format.backgroundColorStyle, format.backgroundColor);
  if (background && background !== '#ffffff') style.bg = { rgb: background };
  const h = format.horizontalAlignment;
  if (h === 'LEFT') style.ht = ALIGN_H.LEFT; else if (h === 'CENTER') style.ht = ALIGN_H.CENTER; else if (h === 'RIGHT') style.ht = ALIGN_H.RIGHT;
  const v = format.verticalAlignment;
  if (v === 'TOP') style.vt = ALIGN_V.TOP; else if (v === 'MIDDLE') style.vt = ALIGN_V.MIDDLE; else if (v === 'BOTTOM') style.vt = ALIGN_V.BOTTOM;
  const wrap = format.wrapStrategy;
  if (wrap === 'OVERFLOW_CELL') style.tb = WRAP.OVERFLOW; else if (wrap === 'CLIP') style.tb = WRAP.CLIP; else if (wrap === 'WRAP' || wrap === 'LEGACY_WRAP') style.tb = WRAP.WRAP;
  if (format.textRotation?.vertical) style.tr = { a: 0, v: 1 };
  else if (format.textRotation?.angle) style.tr = { a: format.textRotation.angle };
  const number = format.numberFormat;
  if (number?.pattern) style.n = { pattern: number.pattern };
  else if (number?.type && DEFAULT_PATTERNS[number.type]) style.n = { pattern: DEFAULT_PATTERNS[number.type]! };
  if (format.borders) {
    const sides = { t: format.borders.top, r: format.borders.right, b: format.borders.bottom, l: format.borders.left };
    const border: NonNullable<UniverStyle['bd']> = {};
    for (const [key, side] of Object.entries(sides) as [keyof typeof sides, GoogleBorder | undefined][]) {
      if (!side?.style || side.style === 'NONE') continue;
      border[key] = { s: BORDER_FROM_GOOGLE[side.style] ?? BORDER.THIN, cl: { rgb: colorOf(side.colorStyle, side.color) ?? '#000000' } };
    }
    if (Object.keys(border).length) style.bd = border;
  }
  return Object.keys(style).length ? style : null;
}

/** Style Univer vers la mise en forme Google : objet complet, car l'enregistrement remplace la mise en forme saisie. */
export function styleToGoogle(style?: UniverStyle | null): GoogleCellFormat {
  if (!style) return {};
  const format: GoogleCellFormat = {};
  const text: NonNullable<GoogleCellFormat['textFormat']> = {};
  if (style.bl) text.bold = true;
  if (style.it) text.italic = true;
  if (style.ul?.s) text.underline = true;
  if (style.st?.s) text.strikethrough = true;
  if (style.fs) text.fontSize = Math.round(style.fs);
  if (style.ff) text.fontFamily = style.ff;
  // La couleur de texte par défaut que l'éditeur d'Univer pose en saisissant n'est pas un choix : rien n'est écrit.
  const color = style.cl?.rgb && style.cl.rgb.trim().toLowerCase() !== UNIVER_DEFAULT_TEXT ? cssToGoogleColor(style.cl.rgb) : null;
  if (color) text.foregroundColorStyle = { rgbColor: color };
  if (Object.keys(text).length) format.textFormat = text;
  const background = cssToGoogleColor(style.bg?.rgb);
  if (background) format.backgroundColorStyle = { rgbColor: background };
  if (style.ht === ALIGN_H.LEFT || style.ht === ALIGN_H.JUSTIFIED) format.horizontalAlignment = 'LEFT';
  else if (style.ht === ALIGN_H.CENTER) format.horizontalAlignment = 'CENTER';
  else if (style.ht === ALIGN_H.RIGHT) format.horizontalAlignment = 'RIGHT';
  if (style.vt === ALIGN_V.TOP) format.verticalAlignment = 'TOP';
  else if (style.vt === ALIGN_V.MIDDLE) format.verticalAlignment = 'MIDDLE';
  else if (style.vt === ALIGN_V.BOTTOM) format.verticalAlignment = 'BOTTOM';
  if (style.tb === WRAP.OVERFLOW) format.wrapStrategy = 'OVERFLOW_CELL';
  else if (style.tb === WRAP.CLIP) format.wrapStrategy = 'CLIP';
  else if (style.tb === WRAP.WRAP) format.wrapStrategy = 'WRAP';
  if (style.tr?.v) format.textRotation = { vertical: true };
  else if (style.tr?.a) format.textRotation = { angle: Math.max(-90, Math.min(90, Math.round(style.tr.a))) };
  if (style.n?.pattern) format.numberFormat = { type: numberFormatType(style.n.pattern), pattern: style.n.pattern };
  if (style.bd) {
    const borders: NonNullable<GoogleCellFormat['borders']> = {};
    const sides = { top: style.bd.t, right: style.bd.r, bottom: style.bd.b, left: style.bd.l };
    for (const [key, side] of Object.entries(sides) as [keyof typeof sides, UniverBorder | undefined][]) {
      if (!side || side.s === BORDER.NONE) continue;
      borders[key] = { style: borderToGoogle(side.s), colorStyle: { rgbColor: cssToGoogleColor(side.cl?.rgb) ?? {} } };
    }
    if (Object.keys(borders).length) format.borders = borders;
  }
  return format;
}

// ── Valeurs ───────────────────────────────────────────────────────────────────────────────────

function valueFromGoogle(value?: GoogleValue): { v: string | number | boolean; t: number } | null {
  if (!value) return null;
  if (value.stringValue !== undefined) {
    // Un texte qui ressemble à un nombre (téléphone, code postal) reste du texte.
    const looksNumeric = value.stringValue.trim() !== '' && Number.isFinite(Number(value.stringValue));
    return { v: value.stringValue, t: looksNumeric ? VALUE_TYPE.FORCE_STRING : VALUE_TYPE.STRING };
  }
  if (value.numberValue !== undefined) return { v: value.numberValue, t: VALUE_TYPE.NUMBER };
  if (value.boolValue !== undefined) return { v: value.boolValue, t: VALUE_TYPE.BOOLEAN };
  if (value.errorValue) return { v: '#ERREUR', t: VALUE_TYPE.STRING };
  return null;
}

export function cellFromGoogle(cell: GoogleCellData): UniverCell | null {
  const out: UniverCell = {};
  const formula = cell.userEnteredValue?.formulaValue;
  const value = formula ? valueFromGoogle(cell.effectiveValue) : valueFromGoogle(cell.userEnteredValue);
  if (formula) out.f = formula;
  if (value) { out.v = value.v; out.t = value.t; }
  const style = styleFromGoogle(cell.userEnteredFormat);
  if (style) out.s = style;
  return Object.keys(out).length ? out : null;
}

/** Valeur saisie à renvoyer à Google ; undefined pour une cellule vide (elle est alors effacée). */
export function valueToGoogle(cell: { v?: string | number | boolean | null; t?: number | null; f?: string | null }): GoogleValue | undefined {
  if (cell.f) return { formulaValue: cell.f.startsWith('=') ? cell.f : `=${cell.f}` };
  const value = cell.v;
  if (value === null || value === undefined || value === '') return undefined;
  if (cell.t === VALUE_TYPE.FORCE_STRING || cell.t === VALUE_TYPE.STRING) return { stringValue: String(value) };
  if (typeof value === 'boolean' || cell.t === VALUE_TYPE.BOOLEAN) {
    return { boolValue: value === true || value === 1 || String(value).toUpperCase() === 'TRUE' };
  }
  if (typeof value === 'number') return Number.isFinite(value) ? { numberValue: value } : { stringValue: String(value) };
  if (cell.t === VALUE_TYPE.NUMBER && value.trim() !== '' && Number.isFinite(Number(value))) return { numberValue: Number(value) };
  return { stringValue: value };
}

// ── Google → classeur affiché ─────────────────────────────────────────────────────────────────

const sheetKey = (sheetId: number) => `g${sheetId}`;

export function googleToUniver(spreadsheet: GoogleSpreadsheet): UniverWorkbook {
  const sheets = [...(spreadsheet.sheets ?? [])]
    .sort((a, b) => (a.properties.index ?? 0) - (b.properties.index ?? 0))
    .slice(0, WORKBOOK_LIMITS.sheets);
  let truncated = (spreadsheet.sheets?.length ?? 0) > WORKBOOK_LIMITS.sheets;
  const out: UniverWorkbook = {
    id: `gs-${spreadsheet.spreadsheetId}`,
    name: spreadsheet.properties?.title ?? 'Tableur Google',
    appVersion: '1.3.1',
    locale: 'frFR',
    styles: {},
    sheetOrder: [],
    sheets: {},
    custom: { spreadsheetId: spreadsheet.spreadsheetId },
  };
  for (const sheet of sheets) {
    const { properties } = sheet;
    const grid = properties.gridProperties ?? {};
    const gridRows = grid.rowCount ?? WORKBOOK_LIMITS.rows;
    const gridColumns = grid.columnCount ?? 26;
    if (gridRows > WORKBOOK_LIMITS.rows || gridColumns > WORKBOOK_LIMITS.columns) truncated = true;
    const rowCount = Math.max(1, Math.min(gridRows, WORKBOOK_LIMITS.rows));
    const columnCount = Math.max(1, Math.min(gridColumns, WORKBOOK_LIMITS.columns));
    const cellData: UniverSheet['cellData'] = {};
    const rowData: NonNullable<UniverSheet['rowData']> = {};
    const columnData: NonNullable<UniverSheet['columnData']> = {};
    let usedRows = 0;
    let usedColumns = 0;
    for (const block of sheet.data ?? []) {
      const top = block.startRow ?? 0;
      const left = block.startColumn ?? 0;
      (block.rowData ?? []).forEach((row, rowOffset) => {
        const r = top + rowOffset;
        if (r >= rowCount) return;
        (row.values ?? []).forEach((value, columnOffset) => {
          const c = left + columnOffset;
          if (c >= columnCount) return;
          const cell = cellFromGoogle(value);
          if (!cell) return;
          (cellData[r] ??= {})[c] = cell;
          usedRows = Math.max(usedRows, r + 1);
          usedColumns = Math.max(usedColumns, c + 1);
        });
      });
      (block.rowMetadata ?? []).forEach((meta, offset) => {
        const r = top + offset;
        if (r < rowCount && meta.pixelSize && meta.pixelSize !== GOOGLE_ROW_HEIGHT) rowData[r] = { h: meta.pixelSize };
      });
      (block.columnMetadata ?? []).forEach((meta, offset) => {
        const c = left + offset;
        if (c < columnCount && meta.pixelSize && meta.pixelSize !== GOOGLE_COLUMN_WIDTH) columnData[c] = { w: meta.pixelSize };
      });
    }
    const mergeData = (sheet.merges ?? []).flatMap((range) => {
      const startRow = range.startRowIndex ?? 0;
      const startColumn = range.startColumnIndex ?? 0;
      const endRow = (range.endRowIndex ?? startRow + 1) - 1;
      const endColumn = (range.endColumnIndex ?? startColumn + 1) - 1;
      return endRow < rowCount && endColumn < columnCount ? [{ startRow, endRow, startColumn, endColumn }] : [];
    });
    const frozenRows = Math.min(grid.frozenRowCount ?? 0, rowCount);
    const frozenColumns = Math.min(grid.frozenColumnCount ?? 0, columnCount);
    const key = sheetKey(properties.sheetId);
    const tabColor = colorOf(properties.tabColorStyle);
    out.sheetOrder.push(key);
    out.sheets[key] = {
      id: key,
      name: properties.title,
      ...(tabColor ? { tabColor } : {}),
      ...(properties.hidden ? { hidden: 1 as const } : {}),
      rowCount,
      columnCount,
      defaultRowHeight: GOOGLE_ROW_HEIGHT,
      defaultColumnWidth: GOOGLE_COLUMN_WIDTH,
      freeze: { xSplit: frozenColumns, ySplit: frozenRows, startRow: frozenRows || -1, startColumn: frozenColumns || -1 },
      mergeData,
      cellData,
      rowData,
      columnData,
      custom: { googleSheetId: properties.sheetId, usedRows, usedColumns },
    };
  }
  if (out.custom) out.custom.truncated = truncated;
  return out;
}

// ── Classeur affiché → enregistrement Google ─────────────────────────────────────────────────

const styleSchema: z.ZodType<UniverStyle> = z.record(z.string(), z.unknown()).transform((value) => value as UniverStyle);
const cellSchema = z.object({
  r: z.number().int().min(0).max(WORKBOOK_LIMITS.rows - 1),
  c: z.number().int().min(0).max(WORKBOOK_LIMITS.columns - 1),
  v: z.union([z.string().max(50_000), z.number(), z.boolean(), z.null()]).optional(),
  t: z.number().int().min(1).max(4).nullable().optional(),
  f: z.string().max(10_000).nullable().optional(),
  s: styleSchema.nullable().optional(),
});
const sheetSchema = z.object({
  /** Identifiant de l'onglet dans le classeur affiché (rattache la réponse au bon onglet). */
  key: z.string().min(1).max(100),
  googleSheetId: z.number().int().min(0).nullable(),
  title: z.string().trim().min(1).max(100),
  index: z.number().int().min(0).max(200),
  rowCount: z.number().int().min(1).max(WORKBOOK_LIMITS.rows),
  columnCount: z.number().int().min(1).max(WORKBOOK_LIMITS.columns),
  frozenRows: z.number().int().min(0).max(WORKBOOK_LIMITS.rows),
  frozenColumns: z.number().int().min(0).max(WORKBOOK_LIMITS.columns),
  writeRows: z.number().int().min(0).max(WORKBOOK_LIMITS.rows),
  writeColumns: z.number().int().min(0).max(WORKBOOK_LIMITS.columns),
  cells: z.array(cellSchema).max(WORKBOOK_LIMITS.cells),
  columnWidths: z.array(z.object({ c: z.number().int().min(0).max(WORKBOOK_LIMITS.columns - 1), w: z.number().int().min(2).max(2000) })).max(WORKBOOK_LIMITS.columns),
  rowHeights: z.array(z.object({ r: z.number().int().min(0).max(WORKBOOK_LIMITS.rows - 1), h: z.number().int().min(2).max(2000) })).max(WORKBOOK_LIMITS.rows),
  merges: z.array(z.object({ r1: z.number().int().min(0), c1: z.number().int().min(0), r2: z.number().int().min(0), c2: z.number().int().min(0) })).max(2000),
  tabColor: z.string().max(40).nullable().optional(),
});
export const WorkbookPayloadSchema = z.object({
  spreadsheetId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, { error: 'Tableur introuvable.' }),
  revision: z.string().max(100).nullable(),
  sheets: z.array(sheetSchema).min(1, { error: 'Le classeur doit garder au moins un onglet.' }).max(WORKBOOK_LIMITS.sheets),
  /** Onglets Google ouverts dans Aumatly : seuls ceux-là peuvent être supprimés (jamais un onglet resté hors de l'éditeur). */
  knownSheetIds: z.array(z.number().int().min(0)).max(500).default([]),
}).refine((payload) => payload.sheets.reduce((total, sheet) => total + sheet.cells.length, 0) <= WORKBOOK_LIMITS.cells, {
  error: 'Le tableur est trop grand pour être enregistré depuis Aumatly : ouvrez-le dans Google Sheets.',
});
export type WorkbookPayload = z.infer<typeof WorkbookPayloadSchema>;
export type SheetPayload = WorkbookPayload['sheets'][number];

/** Texte brut d'une cellule en texte enrichi (Univer) : la mise en forme d'une partie du texte n'est pas reprise. */
function plainText(document: unknown): string | null {
  const stream = (document as { body?: { dataStream?: unknown } } | null)?.body?.dataStream;
  return typeof stream === 'string' ? stream.replace(/[\r\n]+$/, '') : null;
}

/**
 * Prépare l'enregistrement à partir de l'instantané du classeur (`workbook.save()` d'Univer) et des formules relues
 * cellule par cellule (une formule recopiée n'est écrite qu'une fois dans l'instantané).
 */
export function payloadFromSnapshot(
  snapshot: UniverWorkbook,
  formulas: Record<string, string[][]>,
  spreadsheetId: string,
  revision: string | null,
  knownSheetIds: number[] = [],
): WorkbookPayload {
  const sheets = snapshot.sheetOrder.flatMap((key, index) => {
    const sheet = snapshot.sheets[key];
    if (!sheet) return [];
    const cells: SheetPayload['cells'] = [];
    let maxRow = -1;
    let maxColumn = -1;
    for (const [rowKey, row] of Object.entries(sheet.cellData ?? {})) {
      const r = Number(rowKey);
      if (!Number.isInteger(r) || r < 0 || r >= WORKBOOK_LIMITS.rows || !row) continue;
      for (const [columnKey, cell] of Object.entries(row)) {
        const c = Number(columnKey);
        if (!Number.isInteger(c) || c < 0 || c >= WORKBOOK_LIMITS.columns || !cell) continue;
        const style = typeof cell.s === 'string' ? snapshot.styles[cell.s] ?? null : cell.s ?? null;
        const formula = formulas[key]?.[r]?.[c] || cell.f || null;
        // Pour une formule, seule la formule part chez Google : son résultat est recalculé par Google lui-même.
        const value = formula ? null : cell.v ?? (cell.p ? plainText(cell.p) : null);
        if ((value === null || value === undefined || value === '') && !formula && !style) continue;
        cells.push({ r, c, v: value ?? null, t: formula ? null : cell.t ?? null, f: formula, s: style });
        maxRow = Math.max(maxRow, r);
        maxColumn = Math.max(maxColumn, c);
      }
    }
    const custom = sheet.custom ?? {};
    const rowCount = Math.max(1, Math.min(sheet.rowCount ?? WORKBOOK_LIMITS.rows, WORKBOOK_LIMITS.rows));
    const columnCount = Math.max(1, Math.min(sheet.columnCount ?? 26, WORKBOOK_LIMITS.columns));
    const freeze = sheet.freeze;
    return [{
      key,
      googleSheetId: typeof custom.googleSheetId === 'number' ? custom.googleSheetId : null,
      title: (sheet.name ?? `Feuille ${index + 1}`).slice(0, 100) || `Feuille ${index + 1}`,
      index,
      rowCount,
      columnCount,
      frozenRows: Math.max(0, Math.min(freeze?.ySplit ?? 0, rowCount)),
      frozenColumns: Math.max(0, Math.min(freeze?.xSplit ?? 0, columnCount)),
      // Zone réécrite : ce qui est rempli maintenant, et ce qui l'était à l'ouverture (pour effacer ce qui a été vidé).
      writeRows: Math.min(WORKBOOK_LIMITS.rows, Math.max(maxRow + 1, custom.usedRows ?? 0)),
      writeColumns: Math.min(WORKBOOK_LIMITS.columns, Math.max(maxColumn + 1, custom.usedColumns ?? 0)),
      cells,
      columnWidths: Object.entries(sheet.columnData ?? {}).flatMap(([c, data]) => {
        const column = Number(c);
        return data?.w && column < WORKBOOK_LIMITS.columns ? [{ c: column, w: Math.round(data.w) }] : [];
      }),
      rowHeights: Object.entries(sheet.rowData ?? {}).flatMap(([r, data]) => {
        const row = Number(r);
        return data?.h && row < WORKBOOK_LIMITS.rows ? [{ r: row, h: Math.round(data.h) }] : [];
      }),
      merges: (sheet.mergeData ?? []).map((merge) => ({ r1: merge.startRow, c1: merge.startColumn, r2: merge.endRow, c2: merge.endColumn })),
      tabColor: sheet.tabColor ?? null,
    }];
  });
  return { spreadsheetId, revision, sheets, knownSheetIds: [...new Set(knownSheetIds)] };
}

/** Onglets Google présents à l'ouverture du classeur (repère des suppressions faites ensuite dans Aumatly). */
export function sheetIdsOf(workbook: UniverWorkbook): number[] {
  return Object.values(workbook.sheets).flatMap((sheet) => typeof sheet?.custom?.googleSheetId === 'number' ? [sheet.custom.googleSheetId] : []);
}

type ExistingSheet = { sheetId: number; rowCount: number; columnCount: number };
/** Ce que devient chaque onglet après l'enregistrement : son identifiant Google et la zone désormais écrite. */
export type SavedSheet = { key: string; sheetId: number; rows: number; columns: number };

/**
 * Requêtes `batchUpdate` qui rendent le tableur Google identique au classeur affiché dans la zone ouverte : onglets
 * ajoutés, renommés ou supprimés, contenu et mise en forme réécrits, fusions, largeurs, hauteurs, volets figés.
 * Rien n'est écrit au-delà de la zone ouverte. Google applique la liste en entier ou pas du tout.
 */
export function workbookRequests(
  payload: WorkbookPayload,
  existing: ExistingSheet[],
  newSheetId: () => number,
  options: { protectedSheetIds?: number[] } = {},
): { requests: Record<string, unknown>[]; sheets: SavedSheet[] } {
  const requests: Record<string, unknown>[] = [];
  const saved: SavedSheet[] = [];
  const kept = new Set<number>();
  const protectedIds = new Set(options.protectedSheetIds ?? []);
  const known = new Set(payload.knownSheetIds);
  type Planned = { sheet: SheetPayload; sheetId: number; current: ExistingSheet | undefined };
  const sheets = payload.sheets.flatMap((sheet): Planned[] => {
    const current = sheet.googleSheetId === null ? undefined : existing.find((row) => row.sheetId === sheet.googleSheetId);
    // Un onglet copié dans Aumatly garde l'identifiant de l'original : le second devient un nouvel onglet.
    if (current && !kept.has(current.sheetId)) {
      kept.add(current.sheetId);
      // Onglet rempli automatiquement par Aumatly (Demandes, E-mails) : jamais réécrit depuis l'éditeur.
      if (protectedIds.has(current.sheetId)) return [];
      return [{ sheet, sheetId: current.sheetId, current }];
    }
    return [{ sheet, sheetId: newSheetId(), current: undefined }];
  });
  for (const { sheet, sheetId, current } of sheets) {
    const rowCount = Math.max(current?.rowCount ?? 0, sheet.rowCount, sheet.writeRows, 1);
    const columnCount = Math.max(current?.columnCount ?? 0, sheet.columnCount, sheet.writeColumns, 1);
    const gridProperties = { rowCount, columnCount, frozenRowCount: sheet.frozenRows, frozenColumnCount: sheet.frozenColumns };
    const tabColor = cssToGoogleColor(sheet.tabColor);
    if (!current) {
      requests.push({ addSheet: { properties: { sheetId, title: sheet.title, index: sheet.index, gridProperties, ...(tabColor ? { tabColorStyle: { rgbColor: tabColor } } : {}) } } });
    } else {
      requests.push({
        updateSheetProperties: {
          properties: { sheetId, title: sheet.title, index: sheet.index, gridProperties, ...(tabColor ? { tabColorStyle: { rgbColor: tabColor } } : {}) },
          fields: `title,index,gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount,gridProperties.frozenColumnCount${tabColor ? ',tabColorStyle' : ''}`,
        },
      });
    }
    const rows = Math.min(WORKBOOK_LIMITS.rows, sheet.writeRows);
    const columns = Math.min(WORKBOOK_LIMITS.columns, sheet.writeColumns);
    saved.push({ key: sheet.key, sheetId, rows, columns });
    if (rows > 0 && columns > 0) {
      const range = { sheetId, startRowIndex: 0, endRowIndex: rows, startColumnIndex: 0, endColumnIndex: columns };
      const grid: { userEnteredValue?: GoogleValue; userEnteredFormat?: GoogleCellFormat }[][] = Array.from({ length: rows }, () => Array.from({ length: columns }, () => ({})));
      for (const cell of sheet.cells) {
        if (cell.r >= rows || cell.c >= columns) continue;
        const value = valueToGoogle(cell);
        const format = styleToGoogle(cell.s ?? null);
        grid[cell.r]![cell.c] = { ...(value ? { userEnteredValue: value } : {}), ...(Object.keys(format).length ? { userEnteredFormat: format } : {}) };
      }
      requests.push({ unmergeCells: { range } });
      requests.push({ updateCells: { range, rows: grid.map((values) => ({ values })), fields: 'userEnteredValue,userEnteredFormat' } });
      for (const merge of sheet.merges) {
        if (merge.r2 < merge.r1 || merge.c2 < merge.c1 || merge.r2 >= rows || merge.c2 >= columns) continue;
        if (merge.r1 === merge.r2 && merge.c1 === merge.c2) continue;
        requests.push({ mergeCells: { range: { sheetId, startRowIndex: merge.r1, endRowIndex: merge.r2 + 1, startColumnIndex: merge.c1, endColumnIndex: merge.c2 + 1 }, mergeType: 'MERGE_ALL' } });
      }
    }
    for (const { c, w } of sheet.columnWidths) {
      requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 }, properties: { pixelSize: w }, fields: 'pixelSize' } });
    }
    for (const { r, h } of sheet.rowHeights) {
      requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: r, endIndex: r + 1 }, properties: { pixelSize: h }, fields: 'pixelSize' } });
    }
  }
  // Onglets supprimés dans Aumatly : supprimés dans Google, après les ajouts (il en reste toujours un). Un onglet qui n'a
  // jamais été ouvert dans l'éditeur (au-delà des 20 premiers, ajouté entre-temps dans Google) ou rempli par Aumatly reste.
  for (const row of existing) {
    if (known.has(row.sheetId) && !kept.has(row.sheetId) && !protectedIds.has(row.sheetId)) requests.push({ deleteSheet: { sheetId: row.sheetId } });
  }
  return { requests, sheets: saved };
}

/** Modifié ailleurs depuis ce repère ? (une seconde de marge : l'heure de Google est donnée à la seconde près). */
export function changedSince(modifiedTime: string | null, revision: string | null): boolean {
  if (!modifiedTime || !revision) return false;
  const modified = Date.parse(modifiedTime);
  const seen = Date.parse(revision);
  if (!Number.isFinite(modified) || !Number.isFinite(seen)) return modifiedTime !== revision;
  return modified > seen + 1000;
}

/** Lettres de colonne façon tableur : 0 → A, 25 → Z, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    out = String.fromCharCode(65 + rest) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
