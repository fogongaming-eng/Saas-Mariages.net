/**
 * Client Temporal partagé : la même connexion est réutilisée tant que le serveur répond (pas une nouvelle connexion
 * par minute), et l'application repasse en mode direct quand il ne répond plus.
 * Nécessite un serveur Temporal local : TEMPORAL_TEST_ADDRESS (sinon le test est ignoré).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const address = process.env.TEMPORAL_TEST_ADDRESS;

test('Temporal : une seule connexion réutilisée, repli quand le serveur ne répond plus', { skip: !address && 'TEMPORAL_TEST_ADDRESS absent' }, async () => {
  process.env.TEMPORAL_ADDRESS = address;
  delete process.env.TEMPORAL_DISABLED;
  const { temporalClient } = await import('../lib/workflows/client');
  const g = globalThis as unknown as { __temporalAt?: number };
  const first = await temporalClient();
  assert.ok(first, 'serveur joignable : client disponible');
  g.__temporalAt = 0; // plus de 30 secondes plus tard
  const second = await temporalClient();
  assert.equal(second, first, 'même client, même connexion');

  process.env.TEMPORAL_ADDRESS = 'localhost:1'; // une nouvelle connexion échouerait
  await first!.connection.close(); // serveur perdu pour cette connexion
  g.__temporalAt = 0;
  assert.equal(await temporalClient(), null, 'serveur perdu : repli sur le mode direct');
});
