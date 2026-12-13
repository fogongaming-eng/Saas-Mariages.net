import 'server-only';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent, type BlockReason, type ControlStore, type LlmUsage } from '@/lib/control/runner';
import { fournisseurDeTrace, lireConnexion, type Connexion } from '@/lib/assistant-ia/connexion';

// Passerelle de l'assistant (constitution : tout appel à l'IA passe par runAgent, tracé et plafonné). Open WebUI parle
// à Aumatly comme à un fournisseur compatible OpenAI (connexion déclarée par le lanceur du portail, témoins de la
// personne transmis) ; Aumatly relaie au modèle relié, appel après appel, sous runAgent : arrêt d'urgence, plafonds du
// jour de l'espace, trace dans agent_runs et agent_steps avec jetons et coût. Les outils (lib/portail/outils-ia.ts)
// passent tels quels : c'est Open WebUI qui les exécute, avec la session de la personne.

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

/** Identifiant du modèle vu par Open WebUI : toujours le même, quel que soit le modèle relié derrière. */
export const MODELE_ASSISTANT = 'aumatly';
export const NOM_ASSISTANT = 'Assistant Aumatly';

const corpsSchema = z.object({
  model: z.string().max(200).optional(),
  messages: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
  tools: z.array(z.record(z.string(), z.unknown())).max(128).optional(),
  tool_choice: z.unknown().optional(),
  parallel_tool_calls: z.boolean().optional(),
  stream: z.boolean().optional(),
  temperature: z.number().min(0).max(2).optional(),
  top_p: z.number().min(0).max(1).optional(),
  max_tokens: z.number().int().positive().max(1_000_000).optional(),
  max_completion_tokens: z.number().int().positive().max(1_000_000).optional(),
  stop: z.union([z.string().max(200), z.array(z.string().max(200)).max(8)]).optional(),
  response_format: z.record(z.string(), z.unknown()).optional(),
  seed: z.number().int().optional(),
});

/** Liste des modèles pour Open WebUI : l'assistant seul, et seulement quand un modèle est relié. */
export function listeModeles(env: Env = process.env) {
  const connexion = lireConnexion(env);
  return {
    object: 'list',
    data: connexion ? [{ id: MODELE_ASSISTANT, object: 'model', created: 0, owned_by: 'aumatly', name: NOM_ASSISTANT }] : [],
  };
}

/** Erreur au format OpenAI : Open WebUI affiche `error.message` dans la discussion. */
export function erreurOpenAI(statut: number, message: string, code: string): Response {
  return Response.json({ error: { message, type: 'aumatly', code } }, { status: statut, headers: { 'Cache-Control': 'no-store' } });
}

const BLOCAGES: Record<BlockReason, [number, string]> = {
  disabled: [503, 'L’assistant est arrêté : l’arrêt d’urgence de tous les agents est en cours.'],
  kill_switch: [503, 'L’assistant est arrêté par le fondateur (arrêt d’urgence).'],
  paused: [503, 'L’assistant est en pause.'],
  call_cap: [429, 'L’assistant a atteint le nombre d’échanges prévu aujourd’hui pour votre espace : il reprendra demain.'],
  budget: [429, 'L’assistant a atteint le budget prévu aujourd’hui pour votre espace : il reprendra demain.'],
  global_budget: [429, 'Le budget du jour de la plateforme est atteint : l’assistant reprendra demain.'],
};

function injoignable(connexion: Connexion): string {
  if (connexion.fournisseur === 'ollama') return 'Le modèle local ne répond pas : ouvrez l’application Ollama sur l’ordinateur d’Aumatly, puis réessayez.';
  return `${connexion.libelle} ne répond pas pour l’instant : réessayez dans un instant.`;
}

function messageAmont(connexion: Connexion, statut: number): string {
  if (statut === 401 || statut === 403) return `${connexion.libelle} refuse la clé de l’assistant : reliez de nouveau votre modèle depuis l’assistant.`;
  if (statut === 402) return `${connexion.libelle} indique que le crédit du compte est épuisé.`;
  if (statut === 404) return `${connexion.libelle} ne connaît pas le modèle « ${connexion.modele} » : choisissez-en un autre depuis l’assistant.`;
  if (statut === 429) return `${connexion.libelle} limite les demandes pour l’instant : réessayez dans un moment.`;
  return `${connexion.libelle} a répondu par une erreur (${statut}).`;
}

function entetes(connexion: Connexion): Record<string, string> {
  const base: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!connexion.cle) return base;
  if (connexion.fournisseur === 'anthropic') return { ...base, Authorization: `Bearer ${connexion.cle}`, 'x-api-key': connexion.cle };
  if (connexion.fournisseur === 'openrouter') return { ...base, Authorization: `Bearer ${connexion.cle}`, 'X-Title': 'Aumatly' };
  return { ...base, Authorization: `Bearer ${connexion.cle}` };
}

type Bilan = {
  texte: string;
  appelsOutils: string[];
  fin: string | null;
  interrompu: boolean;
  usage: { entree: number; sortie: number; coutUsd: number | null } | null;
};

const TEXTE_MAX = 1_500;

/** Lit une réponse ou un morceau de flux compatible OpenAI : texte, outils demandés, motif de fin, consommation. */
function lireMorceau(bilan: Bilan, donnees: unknown) {
  const objet = donnees as {
    choices?: { delta?: { content?: unknown; tool_calls?: { function?: { name?: unknown } }[] }; message?: { content?: unknown; tool_calls?: { function?: { name?: unknown } }[] }; finish_reason?: unknown }[];
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown } | null;
  } | null;
  for (const choix of objet?.choices ?? []) {
    const partie = choix.delta ?? choix.message;
    if (typeof partie?.content === 'string' && bilan.texte.length < TEXTE_MAX) bilan.texte = (bilan.texte + partie.content).slice(0, TEXTE_MAX);
    for (const appel of partie?.tool_calls ?? []) {
      const nom = appel.function?.name;
      if (typeof nom === 'string' && nom && !bilan.appelsOutils.includes(nom)) bilan.appelsOutils.push(nom);
    }
    if (typeof choix.finish_reason === 'string') bilan.fin = choix.finish_reason;
  }
  const usage = objet?.usage;
  if (usage && (typeof usage.prompt_tokens === 'number' || typeof usage.completion_tokens === 'number')) {
    bilan.usage = {
      entree: Number(usage.prompt_tokens ?? 0) || 0,
      sortie: Number(usage.completion_tokens ?? 0) || 0,
      coutUsd: typeof usage.cost === 'number' && Number.isFinite(usage.cost) ? usage.cost : null,
    };
  }
}

/** Relaie l'appel au fournisseur ; la première réponse (flux ou erreur) part vers Open WebUI par `demarrer`. */
async function appeler(
  connexion: Connexion, charge: Record<string, unknown>, fetchFn: Fetch, controleur: AbortController, demarrer: (reponse: Response) => void,
): Promise<Bilan> {
  const bilan: Bilan = { texte: '', appelsOutils: [], fin: null, interrompu: false, usage: null };
  let amont: Response;
  try {
    amont = await fetchFn(`${connexion.urlBase}/chat/completions`, {
      method: 'POST', headers: entetes(connexion), body: JSON.stringify(charge),
      signal: AbortSignal.any([controleur.signal, AbortSignal.timeout(600_000)]),
    });
  } catch (cause) {
    demarrer(erreurOpenAI(502, injoignable(connexion), 'fournisseur_injoignable'));
    throw new Error(`${connexion.libelle} injoignable : ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  if (!amont.ok) {
    const detail = (await amont.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    demarrer(erreurOpenAI(amont.status === 429 ? 429 : 502, messageAmont(connexion, amont.status), 'fournisseur'));
    throw new Error(`${connexion.libelle} : ${amont.status} ${detail}`);
  }
  if (charge.stream !== true || !amont.body) {
    const donnees = await amont.json().catch(() => null);
    if (!donnees) {
      demarrer(erreurOpenAI(502, `${connexion.libelle} a renvoyé une réponse illisible.`, 'fournisseur'));
      throw new Error(`${connexion.libelle} : réponse illisible`);
    }
    demarrer(Response.json(donnees, { headers: { 'Cache-Control': 'no-store' } }));
    lireMorceau(bilan, donnees);
    return bilan;
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const ecrivain = writable.getWriter();
  demarrer(new Response(readable, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } }));
  const lecteur = amont.body.getReader();
  const decodeur = new TextDecoder();
  let tampon = '';
  const lireLignes = (fin: boolean) => {
    const lignes = tampon.split('\n');
    tampon = fin ? '' : lignes.pop() ?? '';
    for (const ligne of lignes) {
      const propre = ligne.trim();
      if (!propre.startsWith('data:')) continue;
      const contenu = propre.slice(5).trim();
      if (!contenu || contenu === '[DONE]') continue;
      try { lireMorceau(bilan, JSON.parse(contenu)); } catch { /* morceau incomplet ou commentaire : ignoré */ }
    }
  };
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      try {
        await ecrivain.write(value);
      } catch {
        // La personne a arrêté la réponse (ou fermé la page) : l'appel au fournisseur s'arrête aussi.
        bilan.interrompu = true;
        controleur.abort();
        break;
      }
      tampon += decodeur.decode(value, { stream: true });
      lireLignes(false);
    }
    tampon += decodeur.decode();
    lireLignes(true);
  } catch (cause) {
    if (!bilan.interrompu) throw cause;
  } finally {
    await ecrivain.close().catch(() => {});
    if (bilan.interrompu) await lecteur.cancel().catch(() => {});
    else lecteur.releaseLock();
  }
  return bilan;
}

/** Dernier message de la personne (résumé pour la trace). */
function derniereDemande(messages: Record<string, unknown>[]): string {
  const message = [...messages].reverse().find((entree) => entree.role === 'user');
  const contenu = message?.content;
  if (typeof contenu === 'string') return contenu.slice(0, 500);
  if (Array.isArray(contenu)) {
    return contenu.map((partie) => (partie as { type?: unknown; text?: unknown })?.type === 'text' ? String((partie as { text?: unknown }).text ?? '') : '').join(' ').slice(0, 500);
  }
  return '';
}

const nomsOutils = (outils: Record<string, unknown>[] | undefined) =>
  (outils ?? []).map((outil) => String((outil.function as { name?: unknown } | undefined)?.name ?? '')).filter(Boolean).slice(0, 40);

/**
 * Un échange de l'assistant avec son modèle, pour un espace : la réponse (flux SSE ou JSON) dès qu'elle commence, ou une
 * erreur claire (aucun modèle relié, arrêt d'urgence, plafond du jour, fournisseur injoignable). La trace est écrite
 * quand l'échange se termine.
 */
export async function completer(
  contexte: { teamId: number },
  corps: unknown,
  options: { env?: Env; fetchFn?: Fetch; store?: ControlStore; signal?: AbortSignal; maintenant?: Date } = {},
): Promise<Response> {
  const env = options.env ?? process.env;
  const connexion = lireConnexion(env);
  if (!connexion) {
    return erreurOpenAI(503, 'Aucun modèle n’est relié à l’assistant : ouvrez l’assistant d’Aumatly pour relier votre modèle ou installer un modèle local.', 'aucun_modele');
  }
  const lu = corpsSchema.safeParse(corps);
  if (!lu.success) return erreurOpenAI(400, 'Requête invalide pour l’assistant.', 'requete_invalide');
  const { model: _ignore, stream = false, ...reste } = lu.data;
  const charge: Record<string, unknown> = {
    ...reste,
    model: connexion.modele,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(connexion.fournisseur === 'openrouter' ? { usage: { include: true } } : {}),
  };

  const controleur = new AbortController();
  options.signal?.addEventListener('abort', () => controleur.abort(), { once: true });
  let demarrer: (reponse: Response) => void = () => {};
  const premiere = new Promise<Response>((resoudre) => { demarrer = resoudre; });

  const resume = {
    modele: `${connexion.fournisseur}:${connexion.modele}`,
    messages: lu.data.messages.length,
    demande: derniereDemande(lu.data.messages),
    outilsOfferts: nomsOutils(lu.data.tools),
    flux: stream,
  };
  const usage = (bilan: Bilan): LlmUsage | null => bilan.usage
    ? {
        provider: fournisseurDeTrace(connexion.fournisseur), model: connexion.modele, inputTokens: bilan.usage.entree, outputTokens: bilan.usage.sortie,
        ...(bilan.usage.coutUsd !== null ? { costCents: bilan.usage.coutUsd * 100 } : {}),
      }
    : { provider: fournisseurDeTrace(connexion.fournisseur), model: connexion.modele };

  runAgent(options.store ?? drizzleControlStore(db), {
    agent: 'assistant',
    teamId: contexte.teamId,
    trigger: 'assistant',
    idempotencyKey: `assistant:${contexte.teamId}:${randomUUID()}`,
    summarize: (bilan: Bilan) => ({ fin: bilan.fin, outils: bilan.appelsOutils, interrompu: bilan.interrompu, longueur: bilan.texte.length }),
    now: options.maintenant,
    env,
  }, (ctx) => ctx.llm('discussion', resume, () => appeler(connexion, charge, options.fetchFn ?? fetch, controleur, demarrer), usage))
    .then((resultat) => {
      if (resultat.status === 'blocked') {
        const [statut, message] = BLOCAGES[resultat.reason];
        demarrer(erreurOpenAI(statut, message, resultat.reason));
      } else if (resultat.status === 'failed') {
        demarrer(erreurOpenAI(502, injoignable(connexion), 'fournisseur'));
      } else if (resultat.status === 'duplicate') {
        demarrer(erreurOpenAI(409, 'Échange déjà en cours.', 'doublon'));
      }
    })
    .catch(() => demarrer(erreurOpenAI(500, 'L’assistant n’a pas pu traiter la demande.', 'interne')));
  return premiere;
}
