/**
 * Robot Mariages.net (Playwright), décision du fondateur du 21 oct. 2026 : poster sur Mariages.net la réponse
 * que le prestataire a validée dans Aumatly. Garde-fous :
 * - le robot tourne sur l'ordinateur du prestataire, dans une fenêtre visible, avec SA session ;
 * - aucun identifiant ni mot de passe Mariages.net n'est demandé ni stocké : s'il faut se connecter, le
 *   prestataire le fait lui-même dans la fenêtre ouverte, le robot attend ;
 * - jamais de contournement : si Mariages.net affiche un contrôle anti-robot, le robot s'arrête et rend la main ;
 * - un envoi = un brouillon validé ; le résultat est vérifié sur la page avant d'être déclaré « envoyé ».
 */
import type { BrowserContext, Page } from 'playwright';

export type RobotOutcome =
  | { status: 'envoye' }
  | { status: 'a_terminer'; reason: 'connexion_requise' | 'controle_anti_robot' | 'champ_introuvable' | 'bouton_introuvable' | 'verification_impossible' | 'lien_absent' };

export type RobotOptions = {
  url: string;
  body: string;
  /** Dossier du profil navigateur (garde la session Mariages.net du prestataire entre deux envois). */
  profileDir: string;
  headless?: boolean;
  /** Temps laissé au prestataire pour se connecter dans la fenêtre (défaut : 10 minutes). */
  loginTimeoutMs?: number;
  /** `false` : le robot remplit, le prestataire clique lui-même sur « Envoyer » (le robot vérifie ensuite). */
  autoSubmit?: boolean;
  /** Pour les tests : ouvre le navigateur autrement (profil temporaire, autre exécutable). */
  launch?: (profileDir: string, headless: boolean) => Promise<BrowserContext>;
};

export function localMariagesAgentEnabled(
  env: { NODE_ENV?: string; MARIAGES_LOCAL_AGENT_ENABLED?: string } = process.env,
) {
  return env.NODE_ENV !== 'production' || env.MARIAGES_LOCAL_AGENT_ENABLED === 'true';
}

const ANTI_BOT = /captcha|cf-challenge|challenge-platform|datadome|perimeterx|are you a robot|v[ée]rifi(?:ez|cation) que vous [êe]tes (?:un )?humain|access denied/i;
const SEND_LABEL = /^\s*(envoyer|r[ée]pondre|send|enviar)\b/i;
const FIELD_HINT = /message|r[ée]ponse|reply|respon|mensaje|texte|text/i;

async function defaultLaunch(profileDir: string, headless: boolean) {
  const { chromium } = await import('playwright');
  return chromium.launchPersistentContext(profileDir, { headless, viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });
}

async function antiBot(page: Page) {
  const html = (await page.content()).slice(0, 200_000);
  if (ANTI_BOT.test(html)) return true;
  return (await page.locator('iframe[src*="captcha"], iframe[src*="challenge"]').count()) > 0;
}

async function loginVisible(page: Page) {
  return page.locator('input[type="password"]:visible').count().then((n) => n > 0);
}

/** Bandeau dans la fenêtre pour dire au prestataire ce qui se passe. */
async function banner(page: Page, text: string) {
  await page.evaluate((message) => {
    let el = document.getElementById('aumatly-robot');
    if (!el) {
      el = document.createElement('div');
      el.id = 'aumatly-robot';
      el.setAttribute('style', 'position:fixed;z-index:2147483647;left:16px;right:16px;bottom:16px;padding:12px 16px;border-radius:8px;background:#0a0a0a;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)');
      document.body.appendChild(el);
    }
    el.textContent = `Aumatly — ${message}`;
  }, text).catch(() => undefined);
}

/** Le champ de réponse : une zone de texte visible, de préférence celle qui parle de message ou de réponse. */
async function findField(page: Page) {
  const candidates = page.locator('textarea:visible, [contenteditable="true"]:visible');
  const count = await candidates.count();
  let best: { index: number; score: number } | null = null;
  for (let i = 0; i < count; i++) {
    const el = candidates.nth(i);
    const hint = await el.evaluate((node) => [node.getAttribute('name'), node.getAttribute('placeholder'), node.getAttribute('aria-label'), node.id].join(' ')).catch(() => '');
    const box = await el.boundingBox().catch(() => null);
    const score = (FIELD_HINT.test(hint) ? 1_000_000 : 0) + (box ? box.width * box.height : 0);
    if (!best || score > best.score) best = { index: i, score };
  }
  return best ? candidates.nth(best.index) : null;
}

async function findSend(page: Page) {
  const buttons = page.locator('button:visible, input[type="submit"]:visible, [role="button"]:visible');
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    const el = buttons.nth(i);
    const label = await el.evaluate((node) => (node as HTMLInputElement).value || node.textContent || node.getAttribute('aria-label') || '').catch(() => '');
    if (SEND_LABEL.test(label)) return el;
  }
  return null;
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

export async function sendOnMariagesNet(options: RobotOptions): Promise<RobotOutcome> {
  if (!/^https:\/\/([a-z0-9-]+\.)*(mariages\.net|bodas\.net)\//i.test(options.url) && !options.launch) return { status: 'a_terminer', reason: 'lien_absent' };
  const headless = options.headless ?? false;
  const context = await (options.launch ?? defaultLaunch)(options.profileDir, headless);
  let keepOpen = false; // en cas d'étape à terminer, la fenêtre reste ouverte pour le prestataire
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

    if (await antiBot(page)) { keepOpen = true; await banner(page, 'Mariages.net demande une vérification : terminez-la puis envoyez la réponse vous-même (le texte est prêt dans Aumatly).'); return { status: 'a_terminer', reason: 'controle_anti_robot' }; }

    if (await loginVisible(page)) {
      await banner(page, 'connectez-vous à Mariages.net dans cette fenêtre. Aumatly n’enregistre pas votre mot de passe et reprend dès que c’est fait.');
      const deadline = Date.now() + (options.loginTimeoutMs ?? 10 * 60_000);
      while (Date.now() < deadline && (await loginVisible(page))) await page.waitForTimeout(1500);
      if (await loginVisible(page)) { keepOpen = true; return { status: 'a_terminer', reason: 'connexion_requise' }; }
      await page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => undefined);
      if (!page.url().startsWith(options.url)) await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
      if (await antiBot(page)) { keepOpen = true; return { status: 'a_terminer', reason: 'controle_anti_robot' }; }
    }

    const field = await findField(page);
    if (!field) { keepOpen = true; await banner(page, 'je ne trouve pas la zone de réponse : collez le texte vous-même.'); return { status: 'a_terminer', reason: 'champ_introuvable' }; }
    await field.click();
    await field.fill(options.body);

    const before = normalize(await page.locator('body').innerText());
    const probe = normalize(options.body).slice(0, 60);
    if (options.autoSubmit === false) {
      await banner(page, 'réponse prête : relisez et cliquez sur « Envoyer ». Aumatly vérifie ensuite.');
    } else {
      const send = await findSend(page);
      if (!send) { keepOpen = true; await banner(page, 'réponse prête, mais je ne trouve pas le bouton « Envoyer » : cliquez-le vous-même.'); return { status: 'a_terminer', reason: 'bouton_introuvable' }; }
      await send.click();
    }

    // Vérification : le texte apparaît dans la conversation et la zone de saisie s'est vidée.
    const deadline = Date.now() + (options.autoSubmit === false ? 10 * 60_000 : 20_000);
    while (Date.now() < deadline) {
      await page.waitForTimeout(800);
      const fieldNow = await findField(page);
      const fieldText = fieldNow ? normalize(await fieldNow.inputValue().catch(async () => (await fieldNow.innerText().catch(() => '')))) : '';
      const pageText = normalize(await page.locator('body').innerText().catch(() => ''));
      if (!fieldText.includes(probe) && pageText.includes(probe) && pageText !== before) return { status: 'envoye' };
    }
    keepOpen = true;
    return { status: 'a_terminer', reason: 'verification_impossible' };
  } finally {
    if (!keepOpen || headless) await context.close().catch(() => undefined);
  }
}
