import 'server-only';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

type Fetch = typeof fetch;

// Connexion en un clic à OpenRouter (OAuth PKCE, flux officiel : https://openrouter.ai/docs/use-cases/oauth-pkce).
// Aumatly envoie la personne sur openrouter.ai avec un défi PKCE ; elle approuve chez OpenRouter (son compte, son mot de
// passe : jamais saisi chez Aumatly) ; OpenRouter la renvoie avec un code à usage unique, échangé contre une clé à son
// nom, révocable sur openrouter.ai. Une adresse de retour localhost est acceptée sur tout port.

export const TEMOIN_PKCE = 'aumatly_openrouter';
export const CHEMIN_PKCE = '/api/aumatly/v1/ia/openrouter';

const base64url = (octets: Buffer) => octets.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Vérificateur (secret, gardé dans un témoin httpOnly), défi envoyé à OpenRouter, état contre la falsification. */
export function nouveauPkce() {
  const verificateur = base64url(randomBytes(48));
  return {
    verificateur,
    defi: base64url(createHash('sha256').update(verificateur).digest()),
    etat: base64url(randomBytes(16)),
  };
}

export function adresseAutorisation(retour: string, defi: string, etat: string): string {
  const params = new URLSearchParams({
    callback_url: retour, code_challenge: defi, code_challenge_method: 'S256', state: etat, key_label: 'Aumatly',
  });
  return `https://openrouter.ai/auth?${params.toString()}`;
}

/** Valeur du témoin : « état.vérificateur » ; lu au retour pour vérifier l'état et prouver le défi. */
export const valeurTemoin = (etat: string, verificateur: string) => `${etat}.${verificateur}`;

export function lireTemoin(valeur: string | null | undefined, etatRecu: string | null): { verificateur: string } | null {
  if (!valeur || !etatRecu) return null;
  const [etat, verificateur] = valeur.split('.');
  if (!etat || !verificateur || !/^[A-Za-z0-9_-]{20,100}$/.test(verificateur)) return null;
  const a = Buffer.from(etat);
  const b = Buffer.from(etatRecu);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { verificateur };
}

/** Échange du code à usage unique (10 minutes) contre la clé de la personne. */
export async function echangerCode(code: string, verificateur: string, fetchFn: Fetch = fetch): Promise<{ ok: true; cle: string } | { ok: false; erreur: string }> {
  if (!/^[A-Za-z0-9._~-]{4,512}$/.test(code)) return { ok: false, erreur: 'Code de retour d’OpenRouter invalide.' };
  try {
    const reponse = await fetchFn('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verificateur, code_challenge_method: 'S256' }),
      signal: AbortSignal.timeout(15_000),
    });
    const corps = (await reponse.json().catch(() => null)) as { key?: unknown } | null;
    if (!reponse.ok || typeof corps?.key !== 'string' || !corps.key) {
      return { ok: false, erreur: 'OpenRouter n’a pas remis de clé (code expiré ou déjà utilisé) : recommencez « Se connecter avec OpenRouter ».' };
    }
    return { ok: true, cle: corps.key };
  } catch {
    return { ok: false, erreur: 'OpenRouter est injoignable : vérifiez la connexion Internet de cet ordinateur, puis recommencez.' };
  }
}

const echapper = (texte: string) => texte.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Petite page de fin, ouverte dans la fenêtre de connexion : dit le résultat, prévient la page d'Aumatly qui l'a ouverte
 * (même origine seulement) et se ferme d'elle-même si tout s'est bien passé.
 */
export function pageDeFin(reussi: boolean, message: string): Response {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aumatly — OpenRouter</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050505;color:#f0f0f0;font:15px/1.5 system-ui,sans-serif}
main{max-width:26rem;padding:2rem}h1{font-size:1.1rem;margin:0 0 .5rem}p{margin:0;color:#b5b5b5}</style></head>
<body><main><h1>${reussi ? 'Assistant relié à OpenRouter' : 'Connexion à OpenRouter interrompue'}</h1><p>${echapper(message)}</p></main>
<script>try{window.opener&&window.opener.postMessage({type:'aumatly:assistant-relie',reussi:${reussi}},location.origin)}catch(e){}
${reussi ? 'setTimeout(function(){window.close()},1500)' : ''}</script></body></html>`;
  return new Response(html, { status: reussi ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
