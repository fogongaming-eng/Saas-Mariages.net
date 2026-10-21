import { PGlite } from '@electric-sql/pglite';
(async () => {
  const db = new PGlite('/tmp/claude-0/pg-ui');
  const t = await db.query<{ id: number }>("select id from teams order by id limit 1");
  const id = t.rows[0]!.id;
  await db.query("delete from destinations where team_id=$1", [id]);
  await db.query(`insert into destinations (team_id, kind, label, config) values ($1,'telegram','Telegram — Camille',$2)`, [id, JSON.stringify({ mode: 'bot', chatId: '1', chatType: 'private', chatTitle: 'Camille' })]);
  console.log('ok', id);
})();
