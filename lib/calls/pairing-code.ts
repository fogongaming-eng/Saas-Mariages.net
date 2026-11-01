// Format des codes d'appairage, sans dépendance serveur (utilisable dans les pages publiques).
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '');
