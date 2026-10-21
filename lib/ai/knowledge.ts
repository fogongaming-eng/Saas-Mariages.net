export type KnowledgeMessage = { kind: 'received' | 'sent'; body: string; createdAt: Date; isFollowUp: boolean };
export type KnowledgeLead = {
  status: 'nouveau' | 'repondu' | 'rdv' | 'devis' | 'gagne' | 'perdu';
  budget: number | null;
  signedAmount: number | null;
  createdAt: Date;
  firstResponseAt: Date | null;
  messages: KnowledgeMessage[];
};
export type Knowledge = {
  totalLeads: number;
  wonLeads: number;
  lostLeads: number;
  winRate: number | null;
  medianFirstResponseHours: number | null;
  winRateFastReply: number | null;
  winRateSlowReply: number | null;
  averageFollowUpsBeforeWin: number | null;
  averageSignedAmount: number | null;
  topQuestions: { topic: string; count: number }[];
  winningExamples: string[];
};

const HOUR = 1000 * 60 * 60;

const TOPICS: { topic: string; words: string[] }[] = [
  { topic: 'tarifs', words: ['tarif', 'prix', 'combien', 'cout'] },
  { topic: 'disponibilité', words: ['disponible', 'disponibilite', 'libre'] },
  { topic: 'devis', words: ['devis'] },
  { topic: 'acompte', words: ['acompte', 'reservation', 'reserver'] },
  { topic: 'déplacement', words: ['deplacement', 'deplacer', 'frais de route'] },
  { topic: 'durée', words: ['duree', 'heures', 'horaires'] },
  { topic: 'album', words: ['album'] },
  { topic: 'photos', words: ['photo'] },
  { topic: 'vidéo', words: ['video', 'film'] },
];

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function calculateMedian(values: number[]): number {
  const sortedValues = values.slice().sort((a, b) => a - b);
  const midIndex = Math.floor(sortedValues.length / 2);
  return sortedValues.length % 2 === 0 ? (sortedValues[midIndex - 1] + sortedValues[midIndex]) / 2 : sortedValues[midIndex];
}

function rate(won: number, lost: number): number | null {
  return won + lost > 0 ? won / (won + lost) : null;
}

export function compileKnowledge(leads: KnowledgeLead[]): Knowledge {
  const totalLeads = leads.length;
  const won = leads.filter((lead) => lead.status === 'gagne');
  const wonLeads = won.length;
  const lostLeads = leads.filter((lead) => lead.status === 'perdu').length;
  const winRate = rate(wonLeads, lostLeads);

  const hoursToReply = (lead: KnowledgeLead) => (lead.firstResponseAt ? (lead.firstResponseAt.getTime() - lead.createdAt.getTime()) / HOUR : null);
  const replyTimes = leads.map(hoursToReply).filter((hours): hours is number => hours !== null && hours >= 0);
  const medianFirstResponseHours = replyTimes.length > 0 ? calculateMedian(replyTimes) : null;

  const closed = leads.filter((lead) => lead.status === 'gagne' || lead.status === 'perdu');
  const countBy = (fast: boolean) => {
    const group = closed.filter((lead) => {
      const hours = hoursToReply(lead);
      return hours !== null && hours >= 0 && (hours < 2) === fast;
    });
    return rate(group.filter((lead) => lead.status === 'gagne').length, group.filter((lead) => lead.status === 'perdu').length);
  };
  const winRateFastReply = countBy(true);
  const winRateSlowReply = countBy(false);

  const averageFollowUpsBeforeWin = wonLeads > 0
    ? won.reduce((sum, lead) => sum + lead.messages.filter((message) => message.kind === 'sent' && message.isFollowUp).length, 0) / wonLeads
    : null;
  const amounts = won.map((lead) => lead.signedAmount).filter((amount): amount is number => typeof amount === 'number' && amount > 0);
  const averageSignedAmount = amounts.length > 0 ? Math.round(amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length) : null;

  const counts = new Map<string, number>();
  for (const lead of leads) {
    for (const message of lead.messages) {
      if (message.kind !== 'received') continue;
      const text = normalize(message.body);
      for (const { topic, words } of TOPICS) {
        if (words.some((word) => text.includes(word))) counts.set(topic, (counts.get(topic) ?? 0) + 1);
      }
    }
  }
  const topQuestions = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([topic, count]) => ({ topic, count }));

  const winningExamples = won
    .map((lead) => lead.messages.filter((message) => message.kind === 'sent' && !message.isFollowUp).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0])
    .filter((message): message is KnowledgeMessage => Boolean(message))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 3)
    .map((message) => message.body.slice(0, 600));

  return { totalLeads, wonLeads, lostLeads, winRate, medianFirstResponseHours, winRateFastReply, winRateSlowReply, averageFollowUpsBeforeWin, averageSignedAmount, topQuestions, winningExamples };
}

export function knowledgeToPrompt(knowledge: Knowledge): string {
  if (knowledge.totalLeads < 3) return '';
  const pct = (value: number) => `${Math.round(value * 100)} %`;
  const lines: string[] = [];
  lines.push(`- ${knowledge.totalLeads} demandes reçues${knowledge.winRate !== null ? `, taux de signature ${pct(knowledge.winRate)}` : ''}.`);
  if (knowledge.medianFirstResponseHours !== null) lines.push(`- Délai médian de première réponse : ${knowledge.medianFirstResponseHours.toFixed(1)} h.`);
  if (knowledge.winRateFastReply !== null && knowledge.winRateSlowReply !== null) {
    lines.push(`- Réussite quand la réponse part en moins de 2 h : ${pct(knowledge.winRateFastReply)} ; plus tard : ${pct(knowledge.winRateSlowReply)}.`);
  }
  if (knowledge.averageSignedAmount !== null) lines.push(`- Montant moyen signé : ${knowledge.averageSignedAmount} €.`);
  if (knowledge.topQuestions.length > 0) lines.push(`- Sujets les plus demandés par les couples : ${knowledge.topQuestions.map((q) => `${q.topic} (${q.count})`).join(', ')}.`);
  if (knowledge.winningExamples.length > 0) {
    lines.push('Exemples de premières réponses qui ont mené à une signature :');
    for (const example of knowledge.winningExamples) lines.push(`- "${example.replace(/\s+/g, ' ').trim()}"`);
  }
  lines.push('Inspire-toi de ces enseignements sans jamais recopier ces exemples mot pour mot.');
  return lines.join('\n').slice(0, 2500);
}
