// Faux serveur Aumatly pour le test de l'application dans l'émulateur (aucune dépendance).
// L'émulateur joint la machine hôte sur 10.0.2.2. Chaque requête est notée dans out/requetes.log.
import http from 'node:http';
import fs from 'node:fs';

const TOKEN = 'aum_ci_jeton_de_test_0123456789abcdef';
const LOG = new URL('./out/requetes.log', import.meta.url);
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
const note = (line) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);

const caller = { leadId: 1, name: 'Léa & Thomas', label: 'Mariages.net · 14 juin 2027 · Domaine de Rochevieille', status: 'nouveau', url: 'http://10.0.2.2:8787/demandes/1' };

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    const auth = req.headers.authorization === `Bearer ${TOKEN}`;
    note(`${req.method} ${req.url} auth=${auth} ${body}`);
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.method === 'POST' && req.url === '/api/appels/appairage/valider') {
      const code = String(JSON.parse(body || '{}').code ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
      return code === 'CITEST01' ? send(200, { token: TOKEN, equipe: 'Atelier Lumière', utilisateur: 'Camille Martin' }) : send(400, { error: 'code_invalide' });
    }
    if (!auth) return send(401, { error: 'unauthorized' });
    if (req.method === 'GET' && req.url === '/api/appels/annuaire') {
      return send(200, { count: 1, entries: [{ number: '+33612345678', display: '+33 6 12 34 56 78', name: caller.name, label: caller.label, leadId: 1 }] });
    }
    if (req.method === 'POST' && req.url === '/api/appels/evenement') {
      const { numero } = JSON.parse(body || '{}');
      return send(200, numero === '+33612345678' ? { found: true, number: numero, caller } : { found: false, number: numero, caller: null });
    }
    if (req.method === 'GET' && req.url === '/api/appels/fiche/1') {
      return send(200, {
        ...caller, phone: '+33 6 12 34 56 78', email: 'lea.thomas@exemple.fr', weddingDate: '2027-06-14', location: 'Domaine de Rochevieille',
        guests: 120, budget: 2500, dateConflict: false, notes: 'Préfèrent être appelés le soir.', receivedAt: '2026-10-20T09:12:00.000Z',
        messages: [
          { from: 'couple', subject: null, body: 'Bonjour, nous nous marions le 14 juin 2027 au Domaine de Rochevieille, avec environ 120 invités. Seriez-vous disponible ?', at: '2026-10-20T09:12:00.000Z' },
          { from: 'vous', subject: 'Votre mariage du 14 juin 2027', body: 'Bonjour Léa & Thomas,\nMerci pour votre message ! Je suis disponible à cette date. Un appel cette semaine ?', at: '2026-10-20T11:40:00.000Z' },
          { from: 'couple', subject: null, body: 'Avec plaisir, nous vous appelons jeudi.', at: '2026-10-21T18:05:00.000Z' },
        ],
        calls: ['2026-10-24T10:00:00.000Z'],
      });
    }
    send(404, { error: 'not_found' });
  });
});
server.listen(8787, '0.0.0.0', () => note('serveur prêt sur 8787'));
