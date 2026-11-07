// Lecture d'un e-mail de demande (notification Mariages.net ou message direct d'un client).
// Le format exact des notifications peut changer : chaque champ est cherché sous plusieurs
// libellés, et le texte complet est toujours conservé dans `message`.

export type ParsedLead = {
  coupleName: string;
  email: string | null;
  phone: string | null;
  weddingDate: string | null; // AAAA-MM-JJ
  guests: number | null;
  location: string | null;
  budget: number | null;
  message: string;
  fromMariagesNet: boolean;
  /** Lien vers la conversation sur la plateforme, s'il y en a un dans l'e-mail. */
  sourceUrl: string | null;
};

export type InboundEmail = {
  from?: string | null;
  replyTo?: string | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
};

const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7,
  aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12,
};

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ' : ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** Lit « 12/06/2027 », « 12-06-27 », « 12 juin 2027 », « samedi 12 juin 2027 » ou « 2027-06-12 ». */
export function parseFrenchDate(input: string): string | null {
  const text = input.toLowerCase();
  let match = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (match) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
    const month = Number(match[2]);
    const day = Number(match[1]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${year}-${pad(month)}-${pad(day)}`;
  }
  match = text.match(/\b(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\s+(\d{4})\b/);
  if (match) {
    const month = MONTHS[match[2].replace('û', 'u')] ?? MONTHS[match[2]];
    if (month) return `${match[3]}-${pad(month)}-${pad(Number(match[1]))}`;
  }
  return null;
}

function parseAmount(input: string): number | null {
  const match = input.replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)(k)?/i);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.')) * (match[2] ? 1000 : 1);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

/** Valeur après un libellé « Libellé : valeur » sur la même ligne. */
function field(text: string, labels: string[]): string | null {
  for (const label of labels) {
    const pattern = new RegExp(`(?:^|\\n)\\s*(?:${label})\\s*[:：]\\s*([^\\n]+)`, 'i');
    const match = text.match(pattern);
    if (match && match[1].trim()) return match[1].trim();
  }
  return null;
}

/** Texte multi-lignes après « Message : », jusqu'à la fin ou une ligne de pied de page. */
function messageBlock(text: string): string | null {
  const match = text.match(/(?:^|\n)\s*(?:message|commentaire|demande|votre message)\s*[:：]\s*([\s\S]+)/i);
  if (!match) return null;
  return match[1].split(/\n\s*(?:--\s*$|r[ée]pondre|cordialement l'[ée]quipe|l'[ée]quipe mariages\.net|ce message a [ée]t[ée] envoy[ée])/i)[0].trim() || null;
}

function senderParts(from: string | null | undefined): { name: string | null; email: string | null } {
  if (!from) return { name: null, email: null };
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (match) return { name: match[1].trim() || null, email: match[2].trim().toLowerCase() };
  const email = from.match(/[^\s<>]+@[^\s<>]+/)?.[0]?.toLowerCase() ?? null;
  return { name: null, email };
}

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const GENERIC_SUBJECT = /^(?:mon |notre |votre |un |une |le |la |l['’])?(?:mariage|devis|renseignements?|informations?|disponibilit[ée]s?|tarifs?|prestation|photos?|vid[ée]o|contact|rendez-vous)\b/i;
const PLATFORM_SENDER = /mariages\.net|bodas\.net|weddingwire|zankyou/i;

export function parseLeadEmail(email: InboundEmail): ParsedLead {
  const text = (email.text?.trim() || (email.html ? htmlToText(email.html) : '')).replace(/\r\n/g, '\n');
  const sender = senderParts(email.from);
  const replyTo = senderParts(email.replyTo);
  const fromMariagesNet = PLATFORM_SENDER.test(`${email.from ?? ''} ${email.subject ?? ''} ${text.slice(0, 2000)}`);

  const nameField = field(text, ['nom(?: et pr[ée]nom)?', 'pr[ée]nom(?: et nom)?', 'nom du couple', 'nom du client', 'de la part de', 'contact', 'mari[ée]s?']);
  const rawSubjectName = email.subject?.match(/(?:demande|message|contact)\s+(?:de|d['’])\s*([^\-–|:]+)/i)?.[1]?.trim();
  const subjectName = rawSubjectName && !GENERIC_SUBJECT.test(rawSubjectName) ? rawSubjectName : undefined;
  const platformSender = sender.email && PLATFORM_SENDER.test(sender.email);
  const coupleName = (nameField || subjectName || (!platformSender ? sender.name : null) || replyTo.name || 'Couple sans nom').slice(0, 160);

  const emailField = field(text, ['e-?mail', 'courriel', 'adresse e-?mail'])?.match(EMAIL_PATTERN)?.[0]?.toLowerCase() ?? null;
  const contactEmail = emailField || replyTo.email || (!platformSender ? sender.email : null);

  const phone = field(text, ['t[ée]l[ée]phone', 't[ée]l\\.?', 'portable', 'mobile'])?.match(/[+\d][\d\s.-]{7,}\d/)?.[0]?.replace(/[^\d+]/g, '') ?? null;
  const dateText = field(text, ['date du mariage', 'date de l[’\']?[ée]v[ée]nement', 'date pr[ée]vue', 'date']);
  const guestsText = field(text, ['nombre d[’\']invit[ée]s', 'invit[ée]s', 'nombre de personnes', 'convives']);
  const location = field(text, ['lieu(?: du mariage| de r[ée]ception)?', 'ville', 'r[ée]gion', 'localisation'])?.slice(0, 200) ?? null;
  const budgetText = field(text, ['budget(?: estim[ée])?']);

  return {
    coupleName,
    email: contactEmail,
    phone,
    weddingDate: dateText ? parseFrenchDate(dateText) : null,
    guests: guestsText ? Number(guestsText.match(/\d+/)?.[0]) || null : null,
    location,
    budget: budgetText ? parseAmount(budgetText) : null,
    message: (messageBlock(text) || text).slice(0, 10000),
    fromMariagesNet,
    sourceUrl: fromMariagesNet ? platformLink(`${email.html ?? ''} ${text}`) : null,
  };
}

/** Jeton de l'espace dans l'adresse de destination : …+<24 caractères hexadécimaux>@… */
export function tokenFromRecipients(recipients: string): string | null {
  return recipients.match(/(?:\+|^|\s)([a-f0-9]{24})(?=@|\s|$)/i)?.[1]?.toLowerCase() ?? null;
}

const LINK = /https?:\/\/[^\s"'<>()]*(?:mariages\.net|bodas\.net)[^\s"'<>()]*/gi;
const NOT_CONVERSATION = /\.(?:png|jpe?g|gif|svg|css|js)(?:\?|$)|unsubscribe|desinscri|d%C3%A9sinscri|privacy|confidentialit|cgu|aide|help|facebook|instagram/i;
const CONVERSATION = /message|messagerie|conversation|demande|solicitud|mensaje|lead|contact|inbox|repondre|r%C3%A9pondre/i;

/** Lien vers la conversation sur Mariages.net : on préfère un lien de messagerie, jamais une image ou un désabonnement. */
export function platformLink(content: string): string | null {
  const links = [...new Set((content.match(LINK) ?? []).map((l) => l.replace(/&amp;/g, '&').replace(/[.,;]+$/, '')))]
    .filter((l) => !NOT_CONVERSATION.test(l) && l.length <= 500);
  return links.find((l) => CONVERSATION.test(l)) ?? null;
}
