// Google Sheets et Drive tenus en mémoire pour les tests serveur : les requêtes d'Aumatly (valeurs, ajouts, mises à jour
// groupées) modifient vraiment un classeur, et le test vérifie ensuite ce que le prestataire y verrait.
type Raw = string | number | boolean;
export type FakeSheet = {
  sheetId: number; title: string; index: number; rowCount: number; columnCount: number;
  grid: (Raw | undefined)[][]; protectedRanges: { description?: string }[];
};
export type FakeCall = { method: string; url: string; body?: unknown };

const column = (letters: string) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;

export class FakeGoogleSheets {
  sheets: FakeSheet[] = [];
  calls: FakeCall[] = [];
  modifiedTime = '2026-11-01T10:00:00.000Z';
  /** Prochaine réponse refusée par Google (pour vérifier qu'Aumatly n'enregistre rien dans ce cas). */
  failNext: number | null = null;

  constructor(readonly spreadsheetId: string, tabs: { title: string; sheetId: number; rows?: Raw[][] }[]) {
    tabs.forEach((tab, index) => this.sheets.push({
      sheetId: tab.sheetId, title: tab.title, index, rowCount: 1000, columnCount: 26, grid: (tab.rows ?? []).map((row) => [...row]), protectedRanges: [],
    }));
  }

  sheet(title: string) { return this.sheets.find((sheet) => sheet.title === title); }

  /** Valeurs d'un onglet comme Google les renvoie (lignes et cellules vides de fin retirées). */
  values(title: string): Raw[][] {
    const grid = this.sheet(title)?.grid ?? [];
    const rows = grid.map((row) => {
      const cells = row.map((cell) => cell ?? '');
      while (cells.length && cells.at(-1) === '') cells.pop();
      return cells;
    });
    while (rows.length && rows.at(-1)!.length === 0) rows.pop();
    return rows;
  }

  private range(a1: string) {
    const match = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/.exec(a1);
    if (!match) throw new Error(`Plage illisible : ${a1}`);
    const title = (match[1] ?? match[2]!).replace(/''/g, "'");
    const sheet = this.sheet(title);
    if (!sheet) throw new Error(`Onglet inconnu : ${title}`);
    return { sheet, c1: column(match[3]!), r1: match[4] ? Number(match[4]) - 1 : 0, c2: match[5] ? column(match[5]) : column(match[3]!), r2: match[6] ? Number(match[6]) - 1 : Infinity };
  }

  private touch() {
    this.modifiedTime = new Date(Date.parse(this.modifiedTime) + 60_000).toISOString();
  }

  private write(sheet: FakeSheet, r: number, c: number, value: Raw | undefined) {
    while (sheet.grid.length <= r) sheet.grid.push([]);
    sheet.grid[r]![c] = value;
  }

  private batch(requests: Record<string, any>[]) {
    for (const request of requests) {
      const [kind, body] = Object.entries(request)[0]!;
      const byId = (id: number) => { const found = this.sheets.find((sheet) => sheet.sheetId === id); if (!found) throw new Error(`Onglet ${id} inconnu`); return found; };
      if (kind === 'addSheet') {
        if (this.sheet(body.properties.title)) throw new Error(`Onglet ${body.properties.title} déjà présent`);
        const index = body.properties.index ?? this.sheets.length;
        for (const sheet of this.sheets) if (sheet.index >= index) sheet.index++;
        this.sheets.push({ sheetId: body.properties.sheetId ?? 1000 + this.sheets.length, title: body.properties.title, index, rowCount: body.properties.gridProperties?.rowCount ?? 1000, columnCount: body.properties.gridProperties?.columnCount ?? 26, grid: [], protectedRanges: [] });
      } else if (kind === 'duplicateSheet') {
        const source = byId(body.sourceSheetId);
        this.sheets.push({ ...source, sheetId: body.newSheetId, title: body.newSheetName, index: body.insertSheetIndex, grid: source.grid.map((row) => [...row]), protectedRanges: [] });
      } else if (kind === 'updateSheetProperties') {
        const sheet = byId(body.properties.sheetId);
        if (body.properties.gridProperties?.rowCount) {
          sheet.rowCount = body.properties.gridProperties.rowCount;
          sheet.grid = sheet.grid.slice(0, sheet.rowCount);
        }
        if (body.properties.gridProperties?.columnCount) sheet.columnCount = body.properties.gridProperties.columnCount;
        if (typeof body.properties.title === 'string' && String(body.fields ?? '').split(',').includes('title')) sheet.title = body.properties.title;
      } else if (kind === 'updateCells') {
        const sheet = byId(body.range.sheetId);
        const top = body.range.startRowIndex ?? 0;
        const left = body.range.startColumnIndex ?? 0;
        const bottom = body.range.endRowIndex ?? sheet.rowCount;
        const right = body.range.endColumnIndex ?? sheet.columnCount;
        for (let r = top; r < bottom; r++) {
          for (let c = left; c < right; c++) {
            const cell = body.rows?.[r - top]?.values?.[c - left];
            const value = cell?.userEnteredValue;
            if (r >= sheet.grid.length && !value) continue;
            this.write(sheet, r, c, value ? value.stringValue ?? value.numberValue ?? value.boolValue ?? value.formulaValue : undefined);
          }
        }
      } else if (kind === 'addProtectedRange') {
        byId(body.protectedRange.range.sheetId).protectedRanges.push({ description: body.protectedRange.description });
      } else if (kind === 'deleteDimension') {
        const sheet = byId(body.range.sheetId);
        if (body.range.dimension === 'ROWS') sheet.grid.splice(body.range.startIndex, body.range.endIndex - body.range.startIndex);
      } else if (kind === 'deleteSheet') {
        this.sheets = this.sheets.filter((sheet) => sheet.sheetId !== body.sheetId);
      } else if (!['repeatCell', 'updateDimensionProperties', 'unmergeCells', 'mergeCells'].includes(kind)) {
        throw new Error(`Requête Google non gérée : ${kind}`);
      }
    }
    this.touch();
    return { replies: requests.map((request) => 'addSheet' in request ? { addSheet: { properties: { sheetId: this.sheet(request.addSheet.properties.title)!.sheetId, title: request.addSheet.properties.title } } } : {}) };
  }

  /** Répond à une requête Google si elle concerne ce classeur ; `null` sinon. */
  handle(url: string, init?: RequestInit): Response | null {
    const method = init?.method ?? 'GET';
    const text = typeof init?.body === 'string' ? init.body : '';
    const body = text.startsWith('{') ? JSON.parse(text) : undefined;
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}`;
    const drive = `https://www.googleapis.com/drive/v3/files/${this.spreadsheetId}`;
    if (!url.startsWith(base) && !url.startsWith(drive)) return null;
    this.calls.push({ method, url, body });
    if (this.failNext) {
      const status = this.failNext;
      this.failNext = null;
      return new Response('{}', { status });
    }
    if (url.startsWith(drive)) return Response.json({ modifiedTime: this.modifiedTime });
    const rest = decodeURIComponent(url.slice(base.length));
    if (method === 'POST' && rest === ':batchUpdate') return Response.json(this.batch(body.requests));
    const values = /^\/values\/([^?]+?)(:append)?(?:\?(.*))?$/.exec(rest);
    if (values) {
      const target = this.range(values[1]!);
      if (method === 'GET') {
        const rows = this.values(target.sheet.title).slice(target.r1, target.r2 === Infinity ? undefined : target.r2 + 1)
          .map((row) => row.slice(target.c1, target.c2 + 1));
        return Response.json({ values: rows });
      }
      const input = (body?.values ?? []) as Raw[][];
      const start = values[2] ? this.values(target.sheet.title).length : target.r1;
      input.forEach((row, offset) => row.forEach((value, c) => this.write(target.sheet, start + offset, target.c1 + c, value)));
      this.touch();
      return Response.json({ updates: {} });
    }
    if (method === 'GET' && rest.startsWith('?')) {
      return Response.json({
        sheets: [...this.sheets].sort((a, b) => a.index - b.index).map((sheet) => ({
          properties: { sheetId: sheet.sheetId, title: sheet.title, index: sheet.index, gridProperties: { rowCount: sheet.rowCount, columnCount: sheet.columnCount } },
          protectedRanges: sheet.protectedRanges,
        })),
      });
    }
    throw new Error(`Requête Google inattendue : ${method} ${url}`);
  }
}
