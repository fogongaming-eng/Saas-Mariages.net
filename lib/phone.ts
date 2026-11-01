// Numéros de téléphone au format international E.164 (+33612345678), pour reconnaître un appelant
// quelle que soit la façon dont le numéro a été écrit (06 12 34 56 78, +33 6…, 0033 6…, 6.12.34.56.78).
// Pays par défaut : France. Fichier sans dépendance : utilisable partout (serveur, interface, tests).

/** Renvoie le numéro au format +XXXXXXXX, ou null s'il n'est pas exploitable. */
export function toE164(raw: string | null | undefined, defaultCountry = '33'): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1).replace(/\+/g, '');
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = defaultCountry + digits.slice(1); // 06 12 34 56 78
  else if (digits.length === 9 && /^[1-9]/.test(digits)) digits = defaultCountry + digits; // 6 12 34 56 78
  // Erreur fréquente : +33 (0)6 12 34 56 78
  if (digits.startsWith('330') && digits.length === 12) digits = '33' + digits.slice(3);
  if (!/^[1-9]\d{6,14}$/.test(digits)) return null;
  if (digits.startsWith('33') && digits.length !== 11) return null; // France : 9 chiffres après +33
  return `+${digits}`;
}

/** Affichage lisible : +33 6 12 34 56 78 pour la France, sinon le format brut. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const fr = e164.match(/^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/);
  return fr ? `+33 ${fr.slice(1).join(' ')}` : e164;
}
