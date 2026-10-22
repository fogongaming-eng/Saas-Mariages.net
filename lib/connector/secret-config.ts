import { CATALOG } from './catalog';
import { decryptSecret, encryptSecret } from '@/lib/google/crypto';

type Config = Record<string, string>;
const SECRET_CONFIG_KEY = 'secretConfigEnc';
const SECRET_CONFIG_PURPOSE = 'destination-config-v1';

export function protectDestinationConfig(kind: string, config: Config, secret?: string): Config {
  const secretFields = CATALOG.find((entry) => entry.kind === kind)?.fields.filter((field) => field.secret) ?? [];
  const values = Object.fromEntries(secretFields.flatMap((field) => config[field.name] ? [[field.name, config[field.name]!]] : []));
  if (!Object.keys(values).length) return config;
  const safe = { ...config };
  for (const field of secretFields) delete safe[field.name];
  safe[SECRET_CONFIG_KEY] = encryptSecret(JSON.stringify(values), secret, SECRET_CONFIG_PURPOSE);
  return safe;
}

export function resolveDestinationConfig(kind: string, config: Config, secret?: string): { config: Config; broken: boolean } {
  const encrypted = config[SECRET_CONFIG_KEY];
  if (!encrypted) return { config, broken: false };
  const decoded = decryptSecret(encrypted, secret, SECRET_CONFIG_PURPOSE);
  if (!decoded) return { config: {}, broken: true };
  try {
    const values = JSON.parse(decoded) as unknown;
    if (!values || typeof values !== 'object' || Array.isArray(values)
      || Object.values(values).some((value) => typeof value !== 'string')) return { config: {}, broken: true };
    const permitted = new Set((CATALOG.find((entry) => entry.kind === kind)?.fields ?? [])
      .filter((field) => field.secret).map((field) => field.name));
    const entries = Object.entries(values).filter(([key]) => permitted.has(key));
    if (entries.length !== Object.keys(values).length) return { config: {}, broken: true };
    const resolved = { ...config, ...Object.fromEntries(entries) };
    delete resolved[SECRET_CONFIG_KEY];
    return { config: resolved, broken: false };
  } catch {
    return { config: {}, broken: true };
  }
}
