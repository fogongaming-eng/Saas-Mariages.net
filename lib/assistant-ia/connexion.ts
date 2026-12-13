// Connexion de l'assistant IA d'Aumatly à un modèle (mission du 12 déc. 2026, phase 5, § 6 ; décision du fondateur du
// 13 déc. : l'assistant propose d'emblée de se connecter au modèle de la personne ou d'installer un modèle en local).
// Fichier pur, testé seul : fournisseurs préconfigurés, lecture de la connexion dans l'environnement, choix du modèle.
//
// Tous les fournisseurs parlent l'API compatible OpenAI. La connexion vaut pour l'installation, comme la clé Gemini des
// tâches d'Aumatly (Paramètres › IA) : elle est rangée dans le fichier .env, côté serveur, et jamais renvoyée au
// navigateur. Aucun mot de passe : une clé d'API, une autorisation OAuth officielle (OpenRouter) ou un modèle local.
// Un abonnement grand public (ChatGPT Plus, Claude Pro, Le Chat Pro, Google One) ne donne aucun accès par API : chaque
// fournisseur le dit en clair à la personne.

import { cloudConfig } from '@/lib/ai/cloud';

type Env = Record<string, string | undefined>;

export const FOURNISSEURS = ['ollama', 'openrouter', 'gemini', 'openai', 'anthropic', 'mistral', 'compatible'] as const;
export type Fournisseur = (typeof FOURNISSEURS)[number];
/** Fournisseurs repris des réglages de l'installation (tâches d'Aumatly), sans réglage propre à l'assistant. */
export type FournisseurInstance = 'xai' | 'vllm';

export type Preset = {
  id: Fournisseur;
  libelle: string;
  /** local : sur cet ordinateur ; oauth : autorisation officielle en un clic ; cle : clé d'API ; compatible : adresse + clé. */
  sorte: 'local' | 'oauth' | 'cle' | 'compatible';
  /** Adresse de l'API compatible OpenAI ; null pour un service compatible (saisie) ; Ollama : OLLAMA_URL. */
  urlBase: string | null;
  resume: string;
  /** Page officielle où la personne crée sa clé (jamais un formulaire d'Aumatly qui demanderait un mot de passe). */
  lienCle?: string;
  etapes: string[];
  /** Ce qu'un abonnement grand public permet ou non, dit sans détour. */
  abonnement?: string;
  /** Modèles préférés pour le choix par défaut, dans l'ordre ; le premier présent chez le fournisseur l'emporte. */
  preferes: RegExp[];
};

export const PRESETS: Record<Fournisseur, Preset> = {
  ollama: {
    id: 'ollama', libelle: 'Modèle local (Ollama)', sorte: 'local', urlBase: null,
    resume: 'Gratuit et privé : le modèle tourne sur cet ordinateur, vos données n’en sortent pas.',
    etapes: [
      'Installez Ollama depuis ollama.com/download (application gratuite et open source), puis ouvrez-la.',
      'Aumatly la détecte, télécharge le modèle conseillé pour cet ordinateur et le relie à l’assistant.',
    ],
    preferes: [/^qwen3\.5:9b/, /^qwen3\.5:4b/, /^qwen3(\.\d+)?:/, /^llama3\.[1-9]/, /^mistral/],
  },
  openrouter: {
    id: 'openrouter', libelle: 'OpenRouter', sorte: 'oauth', urlBase: 'https://openrouter.ai/api/v1',
    resume: 'Un seul compte pour les modèles d’OpenAI, d’Anthropic, de Google, de Mistral… Connexion en un clic, payée à l’usage.',
    etapes: [
      'Cliquez sur « Se connecter avec OpenRouter » : OpenRouter vous demande d’autoriser Aumatly.',
      'Approuvez : OpenRouter remet à Aumatly une clé à votre nom, révocable à tout moment sur openrouter.ai.',
    ],
    abonnement: 'OpenRouter se paie à l’usage, avec des crédits achetés sur openrouter.ai ; quelques modèles y sont gratuits, avec une limite par jour.',
    preferes: [/^google\/gemini-[\d.]+-flash$/, /^openai\/gpt-[\d.]+-mini$/, /^anthropic\/claude-[a-z]*-?haiku/, /^openrouter\/auto$/],
  },
  gemini: {
    id: 'gemini', libelle: 'Gemini (Google)', sorte: 'cle', urlBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
    resume: 'Grande capacité, payé à l’usage, avec une part gratuite chez Google AI Studio.',
    lienCle: 'https://aistudio.google.com/apikey',
    etapes: ['Ouvrez Google AI Studio avec votre compte Google, puis « Créer une clé API ».', 'Copiez la clé avec le bouton « Copier » et collez-la ici.'],
    abonnement: 'Un abonnement Google One ou Gemini Advanced ne donne pas d’accès par API : il faut une clé d’AI Studio.',
    preferes: [/^gemini-[\d.]+-flash$/, /^gemini-[\d.]+-flash-lite$/, /^gemini-[\d.]+-pro$/],
  },
  openai: {
    id: 'openai', libelle: 'OpenAI (ChatGPT)', sorte: 'cle', urlBase: 'https://api.openai.com/v1',
    resume: 'Les modèles GPT d’OpenAI, payés à l’usage.',
    lienCle: 'https://platform.openai.com/api-keys',
    etapes: ['Ouvrez platform.openai.com (compte développeur, distinct de ChatGPT), puis « Create new secret key ».', 'Copiez la clé et collez-la ici.'],
    abonnement: 'L’abonnement ChatGPT (Plus, Pro, Team) ne donne pas accès à l’API : la plateforme d’OpenAI se paie à part, à l’usage.',
    preferes: [/^gpt-[\d.]+-mini$/, /^gpt-4\.1-mini$/, /^gpt-4o-mini$/, /^gpt-[\d.]+$/],
  },
  anthropic: {
    id: 'anthropic', libelle: 'Anthropic (Claude)', sorte: 'cle', urlBase: 'https://api.anthropic.com/v1',
    resume: 'Les modèles Claude d’Anthropic, payés à l’usage.',
    lienCle: 'https://console.anthropic.com/settings/keys',
    etapes: ['Ouvrez la console d’Anthropic (compte distinct de claude.ai), puis « Create Key ».', 'Copiez la clé et collez-la ici.'],
    abonnement: 'L’abonnement Claude (Pro, Max) ne peut pas servir à une autre application : l’API se paie à part, à l’usage.',
    preferes: [/^claude-haiku/, /^claude-[\d-]*haiku/, /^claude-sonnet/, /^claude-[\d-]*sonnet/],
  },
  mistral: {
    id: 'mistral', libelle: 'Mistral AI', sorte: 'cle', urlBase: 'https://api.mistral.ai/v1',
    resume: 'Les modèles de Mistral AI, entreprise française, payés à l’usage.',
    lienCle: 'https://console.mistral.ai/api-keys',
    etapes: ['Ouvrez la console de Mistral AI, puis « Create new key ».', 'Copiez la clé et collez-la ici.'],
    abonnement: 'L’abonnement Le Chat Pro ne donne pas d’accès par API : la clé se crée sur la console de Mistral AI.',
    preferes: [/^mistral-medium-latest$/, /^mistral-small-latest$/, /^mistral-large-latest$/],
  },
  compatible: {
    id: 'compatible', libelle: 'Autre service compatible OpenAI', sorte: 'compatible', urlBase: null,
    resume: 'Groq, xAI, LM Studio, vLLM… : l’adresse de son API compatible OpenAI et, s’il en demande une, sa clé.',
    etapes: ['Copiez l’adresse de l’API (elle finit souvent par /v1) et la clé depuis le site du service.', 'Collez-les ici : Aumatly vérifie la connexion et liste les modèles.'],
    preferes: [],
  },
};

/** Connexion en service, côté serveur seulement : la clé n'est jamais renvoyée au navigateur. */
export type Connexion = {
  fournisseur: Fournisseur | FournisseurInstance;
  libelle: string;
  urlBase: string;
  cle: string | null;
  modele: string;
  /** assistant : réglée pour l'assistant ; instance : la même IA que les tâches d'Aumatly (Paramètres › IA). */
  source: 'assistant' | 'instance';
};

/** Ce que l'interface peut savoir d'une connexion : tout sauf la clé. */
export type ConnexionPublique = Omit<Connexion, 'cle' | 'urlBase'> & { cle: boolean; local: boolean };

export const ENV = {
  fournisseur: 'AUMATLY_ASSISTANT_FOURNISSEUR',
  modele: 'AUMATLY_ASSISTANT_MODELE',
  url: 'AUMATLY_ASSISTANT_URL',
  cle: 'AUMATLY_ASSISTANT_CLE',
} as const;

// Valeurs écrites dans .env : une ligne, sans espace ni caractère qui casserait le fichier.
export const MODELE_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/;
export const CLE_VALIDE = /^[A-Za-z0-9._~+/=:-]{8,400}$/;
export const URL_VALIDE = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~%/+-]*)?$/;

export const sansBarreFinale = (url: string) => url.trim().replace(/\/+$/, '');

/** Adresse d'Ollama (OLLAMA_URL, sinon cet ordinateur), sans /v1. */
export function urlOllama(env: Env = process.env): string {
  const declaree = env.OLLAMA_URL?.trim();
  return sansBarreFinale(declaree && URL_VALIDE.test(declaree) ? declaree : 'http://127.0.0.1:11434');
}

export const estFournisseur = (valeur: unknown): valeur is Fournisseur => FOURNISSEURS.includes(valeur as Fournisseur);

/** Adresse de l'API compatible OpenAI d'un fournisseur préconfiguré (null : saisie obligatoire). */
export function urlDuFournisseur(fournisseur: Fournisseur, env: Env = process.env, saisie?: string | null): string | null {
  if (fournisseur === 'ollama') return `${saisie && URL_VALIDE.test(saisie) ? sansBarreFinale(saisie).replace(/\/v1$/, '') : urlOllama(env)}/v1`;
  if (fournisseur === 'compatible') return saisie && URL_VALIDE.test(saisie.trim()) ? sansBarreFinale(saisie) : null;
  return PRESETS[fournisseur].urlBase;
}

/** Une clé est-elle exigée ? Un modèle local n'en a pas ; un service compatible (LM Studio, vLLM) peut s'en passer. */
export const cleExigee = (fournisseur: Fournisseur) => fournisseur !== 'ollama' && fournisseur !== 'compatible';

/**
 * Connexion de l'assistant : celle réglée pour lui (AUMATLY_ASSISTANT_*), sinon l'IA des tâches d'Aumatly (Gemini ou
 * Grok, modèle des longs documents ; Ollama ; vLLM), sinon aucune : l'assistant propose alors de relier un modèle.
 */
export function lireConnexion(env: Env = process.env): Connexion | null {
  const fournisseur = env[ENV.fournisseur]?.trim();
  const modele = env[ENV.modele]?.trim();
  if (estFournisseur(fournisseur) && modele && MODELE_VALIDE.test(modele)) {
    const urlBase = urlDuFournisseur(fournisseur, env, env[ENV.url]?.trim() || null);
    const cle = env[ENV.cle]?.trim() || null;
    if (urlBase && (cle || !cleExigee(fournisseur))) {
      return { fournisseur, libelle: PRESETS[fournisseur].libelle, urlBase, cle, modele, source: 'assistant' };
    }
  }
  const cloud = cloudConfig('drive', env);
  if (cloud) return { fournisseur: cloud.name, libelle: cloud.label, urlBase: cloud.baseUrl, cle: cloud.apiKey, modele: cloud.model, source: 'instance' };
  const ollama = env.OLLAMA_MODEL?.trim();
  if (ollama && MODELE_VALIDE.test(ollama)) {
    return { fournisseur: 'ollama', libelle: PRESETS.ollama.libelle, urlBase: `${urlOllama(env)}/v1`, cle: null, modele: ollama, source: 'instance' };
  }
  const vllm = env.VLLM_MODEL?.trim();
  if (vllm && MODELE_VALIDE.test(vllm)) {
    const url = sansBarreFinale(env.VLLM_BASE_URL?.trim() || 'http://localhost:8000').replace(/\/v1$/, '');
    return { fournisseur: 'vllm', libelle: 'vLLM (serveur local)', urlBase: `${url}/v1`, cle: env.VLLM_API_KEY?.trim() || null, modele: vllm, source: 'instance' };
  }
  return null;
}

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/;

export function connexionPublique(connexion: Connexion): ConnexionPublique {
  const { cle, urlBase, ...reste } = connexion;
  return { ...reste, cle: Boolean(cle), local: LOCAL.test(urlBase) };
}

/** Lignes à écrire dans .env pour une connexion propre à l'assistant. */
export function lignesConnexion(entree: { fournisseur: Fournisseur; modele: string; url?: string | null; cle?: string | null }): Record<string, string> {
  return {
    [ENV.fournisseur]: entree.fournisseur,
    [ENV.modele]: entree.modele,
    [ENV.url]: entree.fournisseur === 'compatible' || entree.fournisseur === 'ollama' ? entree.url ?? '' : '',
    [ENV.cle]: entree.cle ?? '',
  };
}

/** Identifiants de modèles d'une réponse /models (Gemini préfixe « models/ »), sans doublon, dans l'ordre. */
export function idsDeModeles(corps: unknown): string[] {
  const donnees = (corps as { data?: unknown } | null)?.data;
  if (!Array.isArray(donnees)) return [];
  const ids = donnees
    .map((entree) => String((entree as { id?: unknown } | null)?.id ?? '').replace(/^models\//, '').trim())
    .filter((id) => MODELE_VALIDE.test(id));
  return [...new Set(ids)];
}

/** Modèles qui ne savent pas converser (images, voix, plongements, modération) : jamais proposés à l'assistant. */
const PAS_DE_DISCUSSION = /(embed|embedding|tts|whisper|transcribe|dall-e|image|imagen|veo|moderation|audio|realtime|search-preview|aqa)/i;

/**
 * Modèle conseillé parmi ceux du fournisseur : le premier préféré présent, sinon le premier qui sait converser.
 * Liste rendue : les préférés d'abord, puis les autres par ordre alphabétique (200 au plus).
 */
export function choisirModele(fournisseur: Fournisseur, ids: string[]): { conseille: string | null; modeles: string[] } {
  const conversation = ids.filter((id) => !PAS_DE_DISCUSSION.test(id));
  const preferes: string[] = [];
  for (const motif of PRESETS[fournisseur].preferes) {
    for (const id of [...conversation].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
      if (motif.test(id) && !preferes.includes(id)) preferes.push(id);
    }
  }
  const autres = conversation.filter((id) => !preferes.includes(id)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const modeles = [...preferes, ...autres].slice(0, 200);
  return { conseille: modeles[0] ?? null, modeles };
}

/** Fournisseur noté dans la trace des exécutions (coût calculé pour Gemini, Grok et Claude ; compté sinon). */
export function fournisseurDeTrace(fournisseur: Connexion['fournisseur']): 'gemini' | 'xai' | 'ollama' | 'vllm' | 'anthropic' | 'openai' | 'openrouter' | 'compatible' {
  if (fournisseur === 'mistral') return 'compatible';
  return fournisseur;
}
