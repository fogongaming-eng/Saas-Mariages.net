export type TemporalEnv = Record<string, string | undefined>;
export type TemporalConnectionOptions = {
  address: string;
  connectTimeout: '10s';
  tls?: true;
  apiKey?: string;
};

export const temporalIsRequired = (env: TemporalEnv = process.env) => env.TEMPORAL_REQUIRED === 'true';
export const temporalNamespace = (env: TemporalEnv = process.env) => env.TEMPORAL_NAMESPACE || 'default';

export function temporalConnectionOptions(env: TemporalEnv = process.env): TemporalConnectionOptions {
  const apiKey = env.TEMPORAL_API_KEY;
  return {
    address: env.TEMPORAL_ADDRESS || 'localhost:7233',
    connectTimeout: '10s',
    ...(env.TEMPORAL_TLS === 'true' || apiKey ? { tls: true } : {}),
    ...(apiKey ? { apiKey } : {}),
  };
}
