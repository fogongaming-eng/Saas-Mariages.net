// Simule une base d'avant Better Auth (migrations 0000-0003 + un compte bcrypt), puis applique 0004.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

const db = new PGlite();
const run = async (f) => { for (const s of fs.readFileSync(`lib/db/migrations/${f}`, 'utf8').split('--> statement-breakpoint')) if (s.trim()) await db.exec(s); };
for (const f of ['0000_init.sql','0001_auto_reply.sql','0002_connecteur.sql','0003_rapports.sql']) await run(f);
await db.query("insert into users (email, password_hash, role) values ('ancien@exemple.fr', $1, 'owner')", [bcrypt.hashSync('ancien-mot-de-passe', 10)]);
await run('0004_better_auth.sql');
const r = await db.query("select a.provider_id, a.account_id, u.email, u.email_verified, a.password like '$2%' as bcrypt from accounts a join users u on u.id=a.user_id");
console.log(JSON.stringify(r.rows));
const rls = await db.query("select relname, relrowsecurity from pg_class where relname in ('accounts','sessions','verifications','rate_limits','device_tokens')");
console.log(JSON.stringify(rls.rows));
