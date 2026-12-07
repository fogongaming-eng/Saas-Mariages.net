/**
 * Adresses du portail unifié (OpenWebUI devient l'interface d'Aumatly, docs/ARCHITECTURE_MIGRATION_AUMATLY.md).
 *
 * Pendant la migration, un module n'a qu'une adresse dans le portail une fois sa nouvelle page vérifiée. Les liens
 * rendus par le serveur vers une page déjà migrée sont convertis ; les autres gardent leur adresse `/dashboard/…`,
 * servie par Next.js derrière la porte d'entrée : rien ne casse, le module s'ouvre dans l'ancienne interface.
 * Sans dépendance serveur : utilisable par l'API, les tests et la porte d'entrée.
 */

/** Pages de l'ancienne interface et leur nouvelle adresse. Une ligne par page migrée, dans l'ordre des phases. */
const MIGREES: ReadonlyArray<readonly [RegExp, (correspondance: RegExpExecArray) => string]> = [
  [/^\/dashboard\/?$/, () => '/accueil'],
  [/^\/dashboard\/demandes\/?$/, () => '/demandes'],
  [/^\/dashboard\/demandes\/(\d+)\/?$/, (m) => `/demandes/${m[1]}`],
];

/** Nouvelle adresse d'un lien interne s'il est migré, sinon le lien tel quel (requête et ancre conservées). */
export function versPortail(href: string): string {
  if (!href.startsWith('/')) return href;
  const coupure = href.search(/[?#]/);
  const chemin = coupure === -1 ? href : href.slice(0, coupure);
  const suite = coupure === -1 ? '' : href.slice(coupure);
  for (const [motif, nouvelle] of MIGREES) {
    const correspondance = motif.exec(chemin);
    if (correspondance) return `${nouvelle(correspondance)}${suite}`;
  }
  return href;
}

/** Une page de l'ancienne interface a-t-elle déjà son équivalent dans le portail ? */
export function estMigree(chemin: string): boolean {
  return versPortail(chemin) !== chemin;
}
