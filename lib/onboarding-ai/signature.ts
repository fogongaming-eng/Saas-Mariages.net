// Ce qu'une signature d'e-mail dit d'une entreprise (fichier pur, testé seul) : téléphone, site, ville, métier.
// Règles écrites, pas d'IA : seul ce qui est réellement écrit dans la signature est repris.

/** Texte brut d'un e-mail ou d'une signature HTML (balises retirées, entités courantes décodées). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const PHONE = /(?:\+33|0033|\b0)\s?\(?0?\)?[1-9](?:[\s.-]?\d{2}){4}\b/;

/** Premier numéro de téléphone français, écrit « 06 12 34 56 78 » (ou « +33 6 12 34 56 78 »). */
export function findPhone(text: string): string | null {
  const match = PHONE.exec(text);
  if (!match) return null;
  const digits = match[0].replace(/\D/g, '');
  const national = digits.startsWith('0033') ? digits.slice(4) : digits.startsWith('33') ? digits.slice(2) : digits.slice(1);
  const nine = national.replace(/^0/, '');
  if (nine.length !== 9) return null;
  const pairs = nine.slice(1).match(/\d{2}/g)!.join(' ');
  return match[0].trim().startsWith('+') || digits.startsWith('0033') ? `+33 ${nine[0]} ${pairs}` : `0${nine[0]} ${pairs}`;
}

const NOT_A_SITE = /(?:^|\.)(?:gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|orange|wanadoo|free|sfr|laposte|bbox|aol|protonmail|mariages|bodas|zankyou|google|goo)\.[a-z]+$/i;
const SOCIAL = /(?:^|\.)(?:instagram|facebook|tiktok|pinterest|linkedin|youtube)\.com$/i;
const SITE = /(?<![@\w.-])(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:fr|com|net|org|eu|be|ch|io|co|studio|photo|photography|paris|art|wedding|events?|fun|bzh|corsica))(\/[^\s<>"'),;]*)?/gi;

/** Site de l'entreprise (son propre domaine d'abord, sinon un réseau social), écrit « https://… ». */
export function findWebsite(text: string): string | null {
  let social: string | null = null;
  for (const match of text.matchAll(SITE)) {
    const host = match[1]!.toLowerCase().replace(/^www\./, '');
    if (NOT_A_SITE.test(host)) continue;
    const path = (match[2] ?? '').replace(/[.]+$/, '');
    const url = `https://${match[0].toLowerCase().includes('www.') ? 'www.' : ''}${host}${path}`;
    if (SOCIAL.test(host)) { social ??= url; continue; }
    return url.slice(0, 255);
  }
  return social?.slice(0, 255) ?? null;
}

const CITY = /\b(\d{5})\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’ -]{1,40}?)(?:\s+cedex(?:\s*\d{1,2})?)?\s*(?=$|[\n,|•·–—;(]|\s-\s)/im;
const titleCase = (value: string) => value.toLocaleLowerCase('fr-FR').replace(/(^|[\s'’-])([a-zà-ÿ])/g, (_, start: string, letter: string) => start + letter.toLocaleUpperCase('fr-FR'));

/** Ville d'une adresse (« 69002 Lyon » → « Lyon »), sans « Cedex ». */
export function findCity(text: string): string | null {
  const match = CITY.exec(text);
  if (!match) return null;
  const city = match[2]!.replace(/\s+cedex(?:\s*\d+)?$/i, '').trim();
  if (city.length < 2 || /^(?:tel|tél|fax|mob|port)/i.test(city)) return null;
  return titleCase(city).slice(0, 100);
}

// Métiers du mariage, du plus précis au plus général.
const TRADES: [RegExp, string][] = [
  [/wedding\s*planner|organisat(?:eur|rice) de mariages?|planificat(?:eur|rice)/i, 'Wedding planner'],
  [/officiant|célébrant|cérémonie laïque/i, 'Officiant de cérémonie'],
  [/vid[ée]aste|vid[ée]ographe|film(?:s)? de mariage/i, 'Vidéaste'],
  [/photograph(?:e|ie|er)/i, 'Photographe'],
  [/traiteur|chef à domicile|cuisinier/i, 'Traiteur'],
  [/p[âa]tissi(?:er|ère)|wedding cake|pi[èe]ce montée/i, 'Pâtissier'],
  [/fleuriste|art floral|d[ée]co(?:ration)? florale/i, 'Fleuriste'],
  [/d[ée]corat(?:eur|rice)|sc[ée]nograph/i, 'Décoration'],
  [/\bdj\b|disc[- ]?jockey|sonorisation/i, 'DJ'],
  [/musicien|chanteu(?:r|se)|orchestre|groupe live|quatuor/i, 'Musique live'],
  [/coiffeu(?:r|se)|coiffure/i, 'Coiffure'],
  [/maquilleu(?:r|se)|maquillage/i, 'Maquillage'],
  [/robes? de mari[ée]e|cr[ée]atrice de robes|costumes? de mari/i, 'Robes et costumes de mariage'],
  [/domaine|ch[âa]teau|salle de r[ée]ception|lieu de r[ée]ception|manoir/i, 'Lieu de réception'],
  [/location de (?:mobilier|vaisselle|mat[ée]riel)|loueur/i, 'Location de matériel'],
  [/animat(?:eur|ion)|photobooth|photo ?booth/i, 'Animation'],
];

/** Métier lu dans la signature : la ligne courte qui le nomme (« Photographe de mariage & famille »), sinon le métier. */
export function findTrade(text: string): string | null {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  for (const [pattern, label] of TRADES) {
    const line = lines.find((candidate) => pattern.test(candidate));
    if (!line) continue;
    const clean = line.replace(/\s*[|•·]\s*/g, ' · ').replace(/^[-–—•·\s]+|[-–—•·\s]+$/g, '');
    return clean.length <= 60 && !PHONE.test(clean) && !/@|https?:|www\./i.test(clean) ? clean : label;
  }
  return null;
}

export type SignatureFields = { signature: string | null; phone: string | null; website: string | null; city: string | null; trade: string | null };

/** Tout ce que la signature Gmail apprend sur l'entreprise. Une signature vide ne donne rien. */
export function readSignature(html: string | null | undefined): SignatureFields {
  const text = html ? htmlToText(html) : '';
  if (!text) return { signature: null, phone: null, website: null, city: null, trade: null };
  return { signature: text.slice(0, 500), phone: findPhone(text), website: findWebsite(text), city: findCity(text), trade: findTrade(text) };
}
