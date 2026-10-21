import crypto from 'node:crypto';
import http from 'node:http';

const MAX_BODY = 1024 * 1024;

function sameSecret(received, expected) {
  if (!expected || typeof received !== 'string') return false;
  const a = crypto.createHash('sha256').update(received).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createConnectorServer({ secret, adapters }) {
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/v1/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, adapters: adapters.map(adapter => adapter.kind) }));
      return;
    }

    if (req.method === 'POST' && req.url === '/v1/events') {
      if (!sameSecret(req.headers['x-connector-secret'], secret)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }

      let body = '';
      let tooLarge = false;
      req.on('data', chunk => {
        if (tooLarge) return;
        body += chunk.toString();
        if (body.length > MAX_BODY) {
          tooLarge = true;
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'payload_too_large' }));
        }
      });
      req.on('end', async () => {
        if (tooLarge) return;
        try {
          const event = JSON.parse(body);
          if (typeof event.type !== 'string' || !event.lead || typeof event.lead !== 'object' || !Array.isArray(event.destinations)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'invalid_event' }));
            return;
          }

          const results = await Promise.all(event.destinations.map(async destination => {
            const { id, kind, config } = destination;
            const adapter = adapters.find(a => a.kind === kind);
            if (!adapter) {
              return { id, kind, ok: false, error: 'Type de destination inconnu' };
            }
            try {
              const result = await adapter.send(event, config);
              return { id, kind, ...result };
            } catch (error) {
              return { id, kind, ok: false, error: String(error && error.message || error) };
            }
          }));

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ results }));
        } catch (error) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_event' }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  return server;
}
