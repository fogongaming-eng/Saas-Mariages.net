/**
 * Robot Mariages.net sur de fausses pages (serveur local) : envoi vérifié, connexion faite par le « prestataire »
 * pendant que le robot attend, arrêt net devant un contrôle anti-robot, aucune invention si la page change.
 * Ignoré si le navigateur Playwright n'est pas installé sur la machine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localMariagesAgentEnabled, sendOnMariagesNet } from '../lib/mariages/robot';

import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const available = (() => { try { return existsSync(chromium.executablePath()); } catch { return false; } })();

const CONVERSATION = `<!doctype html><html><body><h1>Conversation avec Léa & Tom</h1><ul id="fil"><li>Bonjour, êtes-vous libre le 12 juin ?</li></ul>
<form id="f"><textarea name="message" placeholder="Écrivez votre message"></textarea><input type="text" name="recherche"><button type="submit">Envoyer</button></form>
<script>document.getElementById('f').onsubmit=(e)=>{e.preventDefault();const t=document.querySelector('textarea');const li=document.createElement('li');li.textContent=t.value;document.getElementById('fil').appendChild(li);t.value='';};</script></body></html>`;
const LOGIN = `<!doctype html><html><body><form method="post" action="/login"><input name="email"><input type="password" name="pwd"><button>Se connecter</button></form></body></html>`;

function serve(): Promise<{ server: Server; url: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const logged = /session=ok/.test(req.headers.cookie ?? '');
      res.setHeader('content-type', 'text/html; charset=utf-8');
      if (req.url === '/login' && req.method === 'POST') { res.writeHead(302, { 'set-cookie': 'session=ok; path=/', location: '/conversation-privee' }); return res.end(); }
      if (req.url === '/conversation') return res.end(CONVERSATION);
      if (req.url === '/conversation-privee') return res.end(logged ? CONVERSATION : LOGIN);
      if (req.url === '/verification') return res.end('<html><body><iframe src="https://example.com/captcha"></iframe>Vérifiez que vous êtes humain</body></html>');
      if (req.url === '/sans-champ') return res.end('<html><body><p>Page changée</p></body></html>');
      res.statusCode = 404; res.end('');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` }));
  });
}

const launch = async () => chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'robot-')), {
  headless: true,
  executablePath: chromium.executablePath(),
});
const body = 'Bonjour Léa et Tom, merci pour votre message : je suis disponible le 12 juin 2027.';

test('agent navigateur : en production, exige une installation locale explicitement activée', () => {
  assert.equal(localMariagesAgentEnabled({ NODE_ENV: 'production' }), false);
  assert.equal(localMariagesAgentEnabled({ NODE_ENV: 'production', MARIAGES_LOCAL_AGENT_ENABLED: 'true' }), true);
  assert.equal(localMariagesAgentEnabled({ NODE_ENV: 'development' }), true);
});

test('envoi : la réponse est postée et vérifiée sur la page', { skip: !available }, async () => {
  const { server, url } = await serve();
  try {
    const outcome = await sendOnMariagesNet({ url: `${url}/conversation`, body, profileDir: '', headless: true, launch });
    assert.deepEqual(outcome, { status: 'envoye' });
  } finally { server.close(); }
});

test('connexion : le robot attend que le prestataire se connecte lui-même, puis envoie', { skip: !available }, async () => {
  const { server, url } = await serve();
  try {
    let context: import('playwright').BrowserContext | null = null;
    const pending = sendOnMariagesNet({
      url: `${url}/conversation-privee`, body, profileDir: '', headless: true, loginTimeoutMs: 20_000,
      launch: async () => (context = await launch()),
    });
    // Le « prestataire » tape ses identifiants dans la fenêtre : le robot, lui, ne les voit jamais.
    for (let i = 0; i < 50 && !context; i++) await new Promise((r) => setTimeout(r, 100));
    const page = (context as unknown as import('playwright').BrowserContext).pages()[0]!;
    await page.waitForSelector('input[type="password"]');
    await page.fill('input[name="email"]', 'pro@exemple.fr');
    await page.fill('input[type="password"]', 'secret');
    await page.click('text=Se connecter');
    assert.deepEqual(await pending, { status: 'envoye' });
  } finally { server.close(); }
});

test('contrôle anti-robot : arrêt immédiat, rien n’est rempli', { skip: !available }, async () => {
  const { server, url } = await serve();
  try {
    const outcome = await sendOnMariagesNet({ url: `${url}/verification`, body, profileDir: '', headless: true, launch });
    assert.deepEqual(outcome, { status: 'a_terminer', reason: 'controle_anti_robot' });
  } finally { server.close(); }
});

test('page modifiée (pas de zone de réponse) : le robot le dit, il n’affirme rien', { skip: !available }, async () => {
  const { server, url } = await serve();
  try {
    const outcome = await sendOnMariagesNet({ url: `${url}/sans-champ`, body, profileDir: '', headless: true, launch });
    assert.deepEqual(outcome, { status: 'a_terminer', reason: 'champ_introuvable' });
  } finally { server.close(); }
});

test('lien hors Mariages.net refusé (sans navigateur de test)', async () => {
  const outcome = await sendOnMariagesNet({ url: 'https://exemple.com/x', body, profileDir: '' });
  assert.deepEqual(outcome, { status: 'a_terminer', reason: 'lien_absent' });
});
