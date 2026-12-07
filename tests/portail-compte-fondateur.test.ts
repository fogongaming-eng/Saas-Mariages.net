import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Compte du fondateur dans la base d'Open WebUI (scripts/portail/compte-fondateur.py), sur une vraie base SQLite au
// format d'Open WebUI. Python 3 est celui d'Open WebUI sur le Mac ; ici, celui de la machine de test.
const python = ['python3', 'python'].find((nom) => spawnSync(nom, ['--version']).status === 0);
const script = join(process.cwd(), 'scripts', 'portail', 'compte-fondateur.py');

function base(utilisateurs: [string, string, string][]) {
  const dossier = mkdtempSync(join(tmpdir(), 'owui-'));
  const chemin = join(dossier, 'webui.db');
  const valeurs = JSON.stringify(utilisateurs);
  execFileSync(python!, ['-c', `
import json, sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.execute('create table user (id text primary key, email text, role text, name text)')
c.execute('create table auth (id text primary key, email text, password text, active integer)')
c.execute('create table chat (id text primary key, user_id text)')
for identifiant, email, role in json.loads(sys.argv[2]):
    c.execute('insert into user values (?, ?, ?, ?)', (identifiant, email, role, 'User'))
    c.execute('insert into auth values (?, ?, ?, 1)', (identifiant, email, 'hash'))
    c.execute('insert into chat values (?, ?)', ('chat-' + identifiant, identifiant))
c.commit()
`, chemin, valeurs]);
  return { dossier, chemin };
}

const lancer = (chemin: string, ...args: string[]) => execFileSync(python!, [script, chemin, ...args], { encoding: 'utf8' }).trim();
const lire = (chemin: string) => JSON.parse(execFileSync(python!, ['-c', `
import json, sqlite3, sys
c = sqlite3.connect(sys.argv[1])
print(json.dumps({'user': c.execute('select id, email from user order by id').fetchall(), 'auth': c.execute('select id, email from auth order by id').fetchall(), 'chat': c.execute('select user_id from chat').fetchall()}))
`, chemin], { encoding: 'utf8' }));

test('compte du fondateur : aller, retour, sauvegarde, et rien sur une base inattendue', { skip: !python && 'Python 3 absent' }, () => {
  const { dossier, chemin } = base([['u1', 'admin@localhost', 'admin']]);
  assert.match(lancer(chemin, '--vers', 'Fondateur@Aumatly.fr'), /^fait .*webui\.db\.avant-portail-/);
  assert.deepEqual(lire(chemin), { user: [['u1', 'fondateur@aumatly.fr']], auth: [['u1', 'fondateur@aumatly.fr']], chat: [['u1']] }, 'mêmes discussions, même identifiant');
  assert.equal(readdirSync(dossier).filter((nom) => nom.includes('avant-portail')).length, 1, 'sauvegarde faite avant l’écriture');
  assert.equal(lancer(chemin, '--vers', 'fondateur@aumatly.fr'), 'deja', 'relancer ne change rien');
  assert.match(lancer(chemin, '--retour', 'fondateur@aumatly.fr'), /^fait /);
  assert.deepEqual(lire(chemin).user, [['u1', 'admin@localhost']]);
});

test('compte du fondateur : plusieurs comptes ou administrateur absent, la base n’est pas touchée', { skip: !python && 'Python 3 absent' }, () => {
  const { dossier, chemin } = base([['u1', 'camille@studio-a.fr', 'user'], ['u2', 'bruno@b.fr', 'admin']]);
  assert.match(lancer(chemin, '--vers', 'fondateur@aumatly.fr'), /^rien/);
  assert.deepEqual(lire(chemin).user, [['u1', 'camille@studio-a.fr'], ['u2', 'bruno@b.fr']]);
  assert.equal(readdirSync(dossier).filter((nom) => nom.includes('avant-portail')).length, 0, 'aucune sauvegarde inutile');
  assert.notEqual(spawnSync(python!, [script, chemin, '--vers', 'pas-une-adresse']).status, 0, 'adresse invalide refusée');
});
