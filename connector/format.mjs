export function buildMessage(event) {
  const { type, recap, lead, draft, links } = event || {};
  const { coupleName, weddingDate, location, guests, budget, email, phone, dateConflict } = lead || {};
  const name = coupleName || 'couple';
  const title = {
    'lead.created': `Nouvelle demande — ${name}`,
    'message.received': `Nouveau message — ${name}`,
    'draft.ready': `Réponse prête — ${name}`,
    'reply.sent': `Réponse envoyée — ${name}`,
    'followup.due': `Relance à faire — ${name}`,
    'report.ready': `Rapport — ${(event && event.teamName) || 'Aumatly'}`
  }[type] || `Aumatly — ${name}`;

  let text = recap || [
    weddingDate && `Date du mariage : ${weddingDate}`,
    location && `Lieu : ${location}`,
    guests && `Invités : ${guests}`,
    budget && `Budget : ${budget}`,
    email && `E-mail : ${email}`,
    phone && `Téléphone : ${phone}`
  ].filter(Boolean).join('\n');

  if (dateConflict && !String(text).includes('date déjà réservée')) {
    text += '\n⚠ Date déjà réservée dans votre agenda.';
  }

  if (draft && draft.body) {
    if (Array.isArray(draft.plan) && draft.plan.length > 0) {
      text += `\n\nPlan de réponse :\n${draft.plan.map((step, index) => `${index + 1}. ${step}`).join('\n')}`;
    }
    text += `\n\nBrouillon de réponse :\n${String(draft.body).slice(0, 600)}`;
  }

  if (links) {
    const lines = [];
    if (links.lead && type !== 'report.ready') lines.push(`Ouvrir la demande : ${links.lead}`);
    if (links.generateReply && type !== 'report.ready') lines.push(`Générer une réponse IA : ${links.generateReply}`);
    if (type === 'report.ready' && links.notifications) lines.push(`Voir le rapport : ${links.notifications}`);
    if (lines.length > 0) text += `\n\n${lines.join('\n')}`;
  }

  return { title, text };
}
