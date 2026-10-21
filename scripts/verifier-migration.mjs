import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const db = new PGlite();
for (const f of ['0000_init.sql','0001_auto_reply.sql','0002_connecteur.sql','0003_rapports.sql']) {
  const sql = fs.readFileSync('lib/db/migrations/'+f,'utf8').split('--> statement-breakpoint');
  for (const s of sql) if (s.trim()) await db.exec(s);
}
const r = await db.query("select table_name, column_name from information_schema.columns where table_name in ('reports') or column_name = 'evaluation'");
console.log(JSON.stringify(r.rows));
