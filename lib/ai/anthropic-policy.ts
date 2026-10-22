export type AnthropicEnv = Record<string, string | undefined>;

export function anthropicPricesConfigured(env: AnthropicEnv = process.env): boolean {
  const input = Number(env.ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK);
  const output = Number(env.ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK);
  return Number.isFinite(input) && input > 0 && Number.isFinite(output) && output > 0;
}

export function anthropicPaidEnabled(env: AnthropicEnv = process.env): boolean {
  return env.ANTHROPIC_PAID_ENABLED === 'true'
    && Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN)
    && anthropicPricesConfigured(env);
}

export function anthropicPaidSetupIssue(env: AnthropicEnv = process.env): string | null {
  if (env.ANTHROPIC_PAID_ENABLED !== 'true') return 'ANTHROPIC_PAID_ENABLED=true est requis pour autoriser la facturation externe.';
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) return 'Une clé API Anthropic est requise.';
  if (!anthropicPricesConfigured(env)) return 'Les tarifs Anthropic par million de jetons doivent être renseignés pour activer les plafonds.';
  return null;
}
