import test from 'node:test';
import assert from 'node:assert/strict';
import { anthropicPaidEnabled, anthropicPaidSetupIssue, anthropicPricesConfigured } from '../lib/ai/anthropic-policy';

test('Claude payant reste fermé par défaut même avec une clé disponible', () => {
  const env = {
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK: '400',
    ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK: '2000',
  };
  assert.equal(anthropicPricesConfigured(env), true);
  assert.equal(anthropicPaidEnabled(env), false);
  assert.match(anthropicPaidSetupIssue(env)!, /ANTHROPIC_PAID_ENABLED/);
});

test('Claude payant exige consentement explicite et prix entrée/sortie valides', () => {
  assert.equal(anthropicPaidEnabled({
    ANTHROPIC_PAID_ENABLED: 'true',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK: '400',
    ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK: '2000',
  }), true);
  assert.equal(anthropicPaidEnabled({
    ANTHROPIC_PAID_ENABLED: 'true',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK: '0',
    ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK: '2000',
  }), false);
  assert.equal(anthropicPaidEnabled({
    ANTHROPIC_PAID_ENABLED: 'true',
    ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK: '400',
    ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK: '2000',
  }), false);
  assert.match(anthropicPaidSetupIssue({ ANTHROPIC_PAID_ENABLED: 'true', ANTHROPIC_API_KEY: 'test' })!, /tarifs/);
});
