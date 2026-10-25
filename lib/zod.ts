// Zod réglé en français : un message par défaut (champ trop long, nombre attendu…) reste compréhensible
// par un prestataire. Importer `z` d'ici plutôt que de 'zod'.
import { z } from 'zod';

z.config(z.locales.fr());

export { z };
