// Portail unifié au lancement (« Démarrer Aumatly ») : la nouvelle interface démarre avec l'application, sans attendre
// l'équipe d'agents, et c'est elle qui s'ouvre dans le navigateur (8 déc. 2026 : le fondateur ne voyait que l'ancienne
// interface sur http://localhost:3000). Fonctions pures ici ; scripts/demarrer.mjs fait le reste.
import { portailUnifie } from '../agents/portail.mjs';

/**
 * Le portail unifié démarre tout de suite, à côté de l'application. AUMATLY_PORTAIL=0 le coupe ; sans portail unifié,
 * le portail dev d'avant reste lancé par l'équipe d'agents (scripts/agents/equipe.mjs), comme jusqu'ici.
 * @param {Record<string, string | undefined>} [env]
 */
export function portailAuDemarrage(env = process.env) {
  return portailUnifie(env) && String(env.AUMATLY_PORTAIL ?? '').trim() !== '0';
}

/**
 * Adresse de la porte d'entrée, celle que lancerPortail ouvre (AUMATLY_PORTAIL_WEB_PORT, sinon 8080).
 * @param {Record<string, string | undefined>} [env]
 */
export function adressePortail(env = process.env) {
  return `http://localhost:${Number(env.AUMATLY_PORTAIL_WEB_PORT || 8080)}`;
}

/**
 * Réglages du portail lancé sans l'équipe : les mêmes adresses que celles que l'équipe lui passait (Paperclip, routeur
 * de modèles). La passerelle des agents attend Paperclip quelques minutes s'il démarre encore.
 * @param {Record<string, string | undefined>} [env]
 * @returns {Record<string, string | undefined>}
 */
export function envPortailAuDemarrage(env = process.env) {
  return {
    ...env,
    PAPERCLIP_API_URL: (env.PAPERCLIP_API_URL || 'http://localhost:3100').replace(/\/+$/, ''),
    AUMATLY_ROUTEUR_PORT: String(Number(env.AUMATLY_ROUTEUR_PORT || 4141)),
  };
}

/**
 * Ce que reçoit l'équipe d'agents : sans le portail quand il est déjà lancé au démarrage (deux Open WebUI se
 * disputeraient le port). Le reste de ses réglages ne change pas.
 * @param {Record<string, string | undefined>} [env]
 * @returns {Record<string, string | undefined>}
 */
export function envEquipe(env = process.env) {
  return portailAuDemarrage(env) ? { ...env, AUMATLY_PORTAIL: '0' } : env;
}

/**
 * Ouvre le navigateur une seule fois, quand l'application répond : sur l'accueil du portail s'il a démarré (jamais sur
 * la discussion de l'assistant, refonte du 8 déc. 2026), sinon sur l'ancienne interface (rien n'est perdu : elle reste
 * là). Renvoie l'adresse ouverte, ou null.
 * @param {{ appPrete: Promise<boolean>, portail: Promise<{ adresse: string | null } | null>, app: string, ouvrir: (adresse: string) => void }} input
 */
export async function ouvrirAuBonEndroit({ appPrete, portail, app, ouvrir }) {
  const [prete, resultat] = await Promise.all([appPrete, portail.catch(() => null)]);
  if (!prete) return null;
  const adresse = resultat?.adresse ? `${resultat.adresse.replace(/\/$/, '')}/accueil` : app;
  ouvrir(adresse);
  return adresse;
}
