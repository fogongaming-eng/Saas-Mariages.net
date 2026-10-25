/**
 * Application Google d'Aumatly (projet Google Cloud « aumatly », client « Client Web 1 »), la même pour tous les
 * prestataires. L'ID client est public : il figure dans chaque adresse de connexion Google. Le code secret, lui,
 * n'est jamais dans le code : il est saisi une fois dans l'assistant et rangé dans .env (droits 600).
 */
export const AUMATLY_GOOGLE_APP = {
  project: 'aumatly',
  clientName: 'Client Web 1',
  clientId: '260486731537-1r5aqd2avh4g63ciaq8kr6m81t52rjrm.apps.googleusercontent.com',
} as const;

/** Page de la console Google où ajouter un code secret au client d'Aumatly. */
export function googleClientConsoleUrl(clientId: string = AUMATLY_GOOGLE_APP.clientId, project: string = AUMATLY_GOOGLE_APP.project) {
  return `https://console.cloud.google.com/auth/clients/${encodeURIComponent(clientId)}?project=${encodeURIComponent(project)}`;
}
