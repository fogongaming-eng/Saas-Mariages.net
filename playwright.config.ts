import { defineConfig, devices } from '@playwright/test';
import { chromium } from 'playwright';

/**
 * Parcours de bout en bout (repris d'Open SaaS) : l'application tourne pour de vrai, sur une base PGlite jetable.
 * Lancer : npm run e2e   (la première fois : npx playwright install chromium)
 */
const PORT = Number(process.env.E2E_PORT || 3217);
const DB = process.env.E2E_DB || './.data/e2e';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: chromium.executablePath() },
  },
  projects: [
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'telephone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: `http://localhost:${PORT}`,
    // La version de production est construite avant de servir (E2E_MODE=dev : serveur de développement).
    timeout: process.env.E2E_MODE === 'dev' ? 240_000 : 900_000,
    reuseExistingServer: false,
    env: {
      PGLITE_DIR: DB,
      AUTH_SECRET: 'e2e-auth-secret-with-more-than-thirty-two-characters',
      ADMIN_EMAILS: 'demo@aumatly.fr',
      SEED_DEMO: '1',
      AGENTS_DISABLED: 'true',
      POSTGRES_URL: '',
      BASE_URL: `http://localhost:${PORT}`,
      TEMPORAL_DISABLED: 'true',
      NEXT_DIST_DIR: '.next-e2e',
      GOOGLE_CLIENT_ID: 'e2e-google-client-id',
      GOOGLE_CLIENT_SECRET: 'e2e-google-client-secret',
      DISCORD_CLIENT_ID: 'e2e-client-id',
      DISCORD_CLIENT_SECRET: 'e2e-client-secret',
      DISCORD_BOT_TOKEN: 'e2e-bot-token',
      AGENTS_API_TOKEN: 'e2e-agents-token-with-more-than-thirty-two-characters',
      // Tableur d'essai (lib/google/workbook-fixture.ts) : seulement pendant ces tests.
      E2E_FIXTURES: '1',
    },
  },
});
