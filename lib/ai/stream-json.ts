// Lecture au fil de l'eau d'une réponse JSON de l'IA (« {"text": "Bonjour…"} ») : le texte du champ demandé est décodé
// morceau par morceau, pour l'afficher pendant qu'il s'écrit. La réponse complète reste ensuite validée par zod.

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };

/**
 * Décodeur incrémental de la valeur texte de `field`. `push(morceau)` renvoie le texte nouvellement décodé (souvent
 * quelques caractères) ; une séquence d'échappement coupée entre deux morceaux est gardée jusqu'au suivant.
 */
export function jsonFieldStreamer(field: string) {
  const opening = new RegExp(`"${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:\\s*"`);
  let buffer = '';
  let cursor = 0;
  let state: 'seeking' | 'inside' | 'done' = 'seeking';
  let decoded = '';
  return {
    push(chunk: string): string {
      buffer += chunk;
      if (state === 'seeking') {
        const match = opening.exec(buffer);
        if (!match) return '';
        state = 'inside';
        cursor = match.index + match[0].length;
      }
      if (state !== 'inside') return '';
      let out = '';
      while (cursor < buffer.length) {
        const character = buffer[cursor]!;
        if (character === '\\') {
          const next = buffer[cursor + 1];
          if (next === undefined) break;
          if (next === 'u') {
            if (cursor + 6 > buffer.length) break;
            const code = Number.parseInt(buffer.slice(cursor + 2, cursor + 6), 16);
            out += Number.isNaN(code) ? '' : String.fromCharCode(code);
            cursor += 6;
          } else {
            out += ESCAPES[next] ?? next;
            cursor += 2;
          }
        } else if (character === '"') {
          state = 'done';
          cursor += 1;
          break;
        } else {
          out += character;
          cursor += 1;
        }
      }
      decoded += out;
      return out;
    },
    /** Tout le texte décodé jusqu'ici. */
    get text() { return decoded; },
    /** La réponse brute reçue (à valider en entier une fois terminée). */
    get raw() { return buffer; },
  };
}
