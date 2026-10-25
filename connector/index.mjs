import { createConnectorServer } from './server.mjs';
import { ADAPTERS as adapters } from './adapters/index.mjs';

const secret = process.env.CONNECTOR_SECRET;
if (!secret) {
  process.stderr.write('Erreur : CONNECTOR_SECRET n\'est pas défini.\n');
  process.exit(1);
}

const port = Number(process.env.CONNECTOR_PORT) || 4710;

const server = createConnectorServer({ secret, adapters });
server.listen(port, '127.0.0.1', () => {
  console.log(`Connecteur Aumatly prêt sur http://127.0.0.1:${port} (adaptateurs : ${adapters.map(a => a.kind).join(', ')})`);
});
