/**
 * Prénom pour saluer, seulement s'il s'agit vraiment du nom d'une personne. À l'inscription par
 * e-mail, le nom enregistré est celui de l'entreprise ou le début de l'adresse : on évite alors
 * « Bienvenue Studio » ou « Bonjour camille.martin ».
 */
export function firstNameOf(name: string | null | undefined, teamName?: string | null): string | null {
  const value = name?.trim();
  if (!value || (teamName && value.toLowerCase() === teamName.trim().toLowerCase()) || /[@._\d]/.test(value)) return null;
  const first = value.split(/\s+/)[0];
  return first.length >= 2 ? first : null;
}
