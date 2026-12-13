import 'server-only';

import { z } from 'zod';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { bibliothequeSchema, listerBibliotheque, NATURES, PERIODES } from '@/lib/portail/bibliotheque';
import { chiffresEspace, ESPACES } from '@/lib/portail/chiffres-espaces';
import { relationsElement } from '@/lib/portail/relations';
import { cleSchema, visualiser, type Vue, type VueDevis } from '@/lib/portail/visualisation';

// Outils métier de l'assistant (mission du 12 déc. 2026, phase 5 ; décision du fondateur du 13 déc. : un serveur
// d'outils OpenAPI, sans dépendance, qu'Open WebUI appelle en transmettant les témoins de la personne connectée).
// Chaque outil lit les services de l'espace déjà testés (bibliothèque, vue « œil », relations, chiffres) : mêmes
// règles, même filtre team_id, rien d'autre. Lecture seule : aucun outil n'envoie, ne modifie ni ne supprime ; une
// action viendra comme une proposition que la personne confirme dans Aumatly. Les avertissements rappellent au modèle
// ce qui est calculé, rédigé par l'IA ou non lu, pour qu'il ne le présente jamais comme une clause certaine.

type Contexte = Pick<ContexteEquipe, 'team' | 'user' | 'role'>;
type Outil = {
  nom: string;
  titre: string;
  description: string;
  entree: z.ZodObject;
  executer: (contexte: Contexte, entree: never) => Promise<Resultat<{ resultat: unknown }>>;
};

const euros = (centimes: number | null) =>
  centimes === null ? null : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(centimes / 100);
const cle = cleSchema.describe('Clé d’un élément, telle que la donne chercher_documents : « devis:12 », « rapport:3 » ou « drive:<identifiant Google> ».');

function avertissements(vue: Vue): string[] {
  if (vue.sorte === 'devis') {
    return [
      'Les montants sont ceux inscrits au devis.',
      'Prix par invité, écart au budget, jours de validité et jours avant le mariage sont des calculs d’Aumatly, pas des clauses.',
      ...(vue.nature === 'contrat' ? ['Les clauses et obligations du contrat ne sont pas lues : seul le document signé (PDF) fait foi.'] : []),
    ];
  }
  if (vue.sorte === 'fichier') {
    return [
      'Le résumé et les étiquettes ont été rédigés par l’IA lors de l’indexation : à vérifier sur l’original.',
      'Aucun montant, date ni clause n’est extrait de ce fichier ; le début du texte est donné tel quel.',
    ];
  }
  return ['Le diagnostic est calculé à partir des objectifs ; le commentaire (narration) a été rédigé par l’IA.'];
}

const chercherSchema = z.object({
  recherche: z.string().trim().max(100).optional().describe('Mots à chercher dans les titres, noms de clients, résumés et textes des fichiers.'),
  nature: z.enum(NATURES).optional().describe('Ne garder qu’une nature d’élément.'),
  client: z.number().int().positive().optional().describe('Numéro de la demande (le client) dont on veut les éléments.'),
  periode: z.enum(PERIODES).optional().describe('Ne garder que les éléments récents : 7j, 30j, 12m, ou tout.'),
  en_attente: z.boolean().optional().describe('Seulement ce qui attend quelque chose : devis envoyé sans réponse, acompte d’un contrat.'),
});
const ouvrirSchema = z.object({ cle });
const comparerSchema = z.object({
  cles: z.array(cle).min(2).max(5).describe('Deux à cinq clés de devis (« devis:12 »), dans l’ordre de comparaison : les écarts se lisent par rapport au premier.'),
});
const chiffresSchema = z.object({
  espace: z.enum(ESPACES).describe('Espace dont on veut les chiffres des 30 derniers jours.'),
  portee: z.enum(['moi', 'equipe']).optional().describe('Pour les tâches : les miennes (par défaut) ou toute l’équipe.'),
});

export const OUTILS: Outil[] = [
  {
    nom: 'chercher_documents',
    titre: 'Chercher dans la bibliothèque',
    description:
      'Cherche dans la bibliothèque de l’espace (contrats, devis, factures, documents, tableaux, rapports, images) par mots, nature, client, période ou ce qui est en attente. Renvoie au plus 20 éléments, chacun avec sa clé à passer à ouvrir_document, relations_document ou comparer_devis.',
    entree: chercherSchema,
    executer: async (contexte, entree: z.infer<typeof chercherSchema>) => {
      const filtre = bibliothequeSchema.parse({
        q: entree.recherche ?? '', nature: entree.nature ?? null, client: entree.client ?? null, periode: entree.periode ?? 'tout', attente: entree.en_attente ? '1' : '0',
      });
      const liste = await listerBibliotheque(contexte, filtre);
      return {
        ok: true,
        resultat: {
          total: liste.total,
          drive_lu: liste.driveIndexe,
          elements: liste.elements.slice(0, 20).map((e) => ({
            cle: e.cle, nature: e.nature, titre: e.titre, client: e.client, demande: e.demandeId, etat: e.etat,
            montant: euros(e.montantCentimes), date: e.date.slice(0, 10), en_attente: e.enAttente, lien: e.lien,
          })),
        },
      };
    },
  },
  {
    nom: 'ouvrir_document',
    titre: 'Ouvrir un élément',
    description:
      'Ouvre un élément de la bibliothèque par sa clé : pour un devis ou un contrat, ses montants, ses prestations, leur répartition, les repères calculés et les autres devis du client ; pour un fichier, ce que l’index en sait ; pour un rapport, ses chiffres et son diagnostic. Lire les avertissements : ils disent ce qui est calculé ou rédigé par l’IA.',
    entree: ouvrirSchema,
    executer: async (contexte, entree: z.infer<typeof ouvrirSchema>) => {
      const lu = await visualiser(contexte, entree.cle);
      return lu.ok ? { ok: true, resultat: { vue: lu.vue, avertissements: avertissements(lu.vue) } } : lu;
    },
  },
  {
    nom: 'relations_document',
    titre: 'Relations d’un élément',
    description:
      'Donne ce qui se rattache à un élément : son client, les autres devis et contrats, les fichiers et tâches et e-mails du client, les fichiers du même dossier, et les documents ou e-mails qui le mentionnent (numéro du devis, nom du fichier). Liens établis sans IA.',
    entree: ouvrirSchema,
    executer: async (contexte, entree: z.infer<typeof ouvrirSchema>) => {
      const lu = await relationsElement(contexte, entree.cle);
      return lu.ok ? { ok: true, resultat: { relations: lu.relations } } : lu;
    },
  },
  {
    nom: 'comparer_devis',
    titre: 'Comparer des devis',
    description:
      'Compare deux à cinq devis ou contrats de l’espace : total TTC, hors taxes, TVA, remise, nombre de prestations, répartition par catégorie, et l’écart de chacun avec le premier. Montants inscrits aux devis, jamais recalculés.',
    entree: comparerSchema,
    executer: async (contexte, entree: z.infer<typeof comparerSchema>) => {
      const vues: VueDevis[] = [];
      for (const une of entree.cles) {
        const lu = await visualiser(contexte, une);
        if (!lu.ok) return lu;
        if (lu.vue.sorte !== 'devis') return { ok: false, erreur: `« ${une} » n’est pas un devis.`, statut: 400 };
        vues.push(lu.vue);
      }
      const reference = vues[0]!.montants.totalCentimes;
      return {
        ok: true,
        resultat: {
          devis: vues.map((vue, index) => ({
            cle: entree.cles[index]!, numero: vue.numero, nature: vue.nature, client: vue.client.nom, etat: vue.etat, creeLe: vue.creeLe.slice(0, 10),
            totalCentimes: vue.montants.totalCentimes, total: euros(vue.montants.totalCentimes), horsTaxe: euros(vue.montants.horsTaxeCentimes),
            tva: euros(vue.montants.tvaCentimes), remisePourcent: vue.montants.remisePourcent, prestations: vue.indicateurs.nombrePrestations,
            parCategorie: vue.parCategorie, ecartAvecLePremierCentimes: vue.montants.totalCentimes - reference,
            ecartAvecLePremier: euros(vue.montants.totalCentimes - reference),
          })),
          avertissements: ['Montants inscrits aux devis ; les écarts sont des différences calculées par Aumatly.'],
        },
      };
    },
  },
  {
    nom: 'chiffres_espace',
    titre: 'Chiffres d’un espace',
    description:
      'Chiffres des 30 derniers jours d’un espace, avec ceux des 30 jours d’avant pour comparer : demandes (reçues, délai moyen de réponse, en attente, à relancer), devis (envoyés, montant proposé, acceptés, refusés, conversion, en jeu), clients (nouveaux, prospects, actifs) ou tâches (à faire, en cours, en retard, terminées). Montants en centimes.',
    entree: chiffresSchema,
    executer: async (contexte, entree: z.infer<typeof chiffresSchema>) => ({
      ok: true,
      resultat: await chiffresEspace(contexte, { espace: entree.espace, portee: entree.portee ?? 'moi' }),
    }),
  },
];

/** Document OpenAPI 3.1 des outils, lu par Open WebUI (un chemin POST par outil, corps JSON décrit). */
export function documentOpenAPI() {
  return {
    openapi: '3.1.0' as const,
    info: {
      title: 'Aumatly',
      version: '1',
      description: 'Outils métier d’Aumatly pour l’assistant : lecture seule, données de l’espace de la personne connectée.',
    },
    paths: Object.fromEntries(OUTILS.map((outil) => [`/${outil.nom}`, {
      post: {
        operationId: outil.nom,
        summary: outil.titre,
        description: outil.description,
        requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(outil.entree, { io: 'input' }) as Record<string, unknown> & { type: string } } } },
        responses: { '200': { description: 'Résultat de l’outil', content: { 'application/json': { schema: { type: 'object' } } } } },
      },
    }])) as Record<string, { post: { operationId: string; summary: string; description: string; requestBody: { required: boolean; content: { 'application/json': { schema: Record<string, unknown> & { type: string } } } } } }>,
  };
}

/** Exécute un outil pour la personne connectée : entrée validée, résultat ou erreur claire (400, 404). */
export async function executerOutil(contexte: Contexte, nom: string, entree: unknown): Promise<Resultat<{ resultat: unknown }>> {
  const outil = OUTILS.find((candidat) => candidat.nom === nom);
  if (!outil) return { ok: false, erreur: 'Outil inconnu.', statut: 404 };
  const lu = outil.entree.safeParse(entree ?? {});
  if (!lu.success) {
    return { ok: false, erreur: `Entrée invalide : ${lu.error.issues.map((i) => `${i.path.join('.') || 'entrée'} — ${i.message}`).join(' ; ')}`, statut: 400 };
  }
  return outil.executer(contexte, lu.data as never);
}
