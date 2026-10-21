// Petit utilitaire partagé : requête avec délai maximum, jamais d'exception, jamais de secret dans l'erreur.
export async function request(url, init, label, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) return { ok: false, error: `${label} a répondu ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.name === 'AbortError' ? 'Temps d\'attente dépassé' : `Erreur d'envoi vers ${label}` };
  } finally {
    clearTimeout(timer);
  }
}
const json = { 'Content-Type': 'application/json' };
export const postJson = (url, body, label, headers = {}) => request(url, { method: 'POST', headers: { ...json, ...headers }, body: JSON.stringify(body) }, label);
