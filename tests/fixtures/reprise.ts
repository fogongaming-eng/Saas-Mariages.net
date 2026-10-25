/** Données fictives au format de l'export Supabase (schéma 0013), pour les tests de reprise. */
import type { RepriseFile } from '../../lib/db/reprise';

export const FILE: RepriseFile = {
  source: 'nuptia', exportedAt: '2026-10-25T21:39:38Z', format: 1,
  tables: {
    runtime_profiles: [{ name: 'prudent', description: 'ancienne description', auto_send_enabled: false, escalation_mode: 'block', daily_call_cap: 200, daily_budget_cents: 50, global_daily_cap_cents: 300, max_autonomy: 'L0' }],
    teams: [
      { id: 1, name: 'Atelier Test', created_at: '2026-10-19T13:27:31.922364', updated_at: '2026-10-19T13:27:31.922364', inbound_token: 'aaaaaaaaaaaaaaaaaaaaaaaa', auto_draft: true, auto_follow_up: false, follow_up_days: [3, 7], auto_reply: false, lead_senders: [], colonne_disparue: 'ignorée' },
      { id: 2, name: 'pro.test', created_at: '2026-10-23T11:09:13.971565', updated_at: '2026-10-23T11:09:13.971565', inbound_token: 'bbbbbbbbbbbbbbbbbbbbbbbb', auto_draft: true, auto_follow_up: false, follow_up_days: [3, 7], auto_reply: false, lead_senders: [] },
    ],
    users: [
      { id: 1, name: 'Camille Test', email: 'camille@exemple.fr', password_hash: '$2b$10$abcdefghijklmnopqrstuv', role: 'owner', created_at: '2026-10-19T13:27:31.889512', updated_at: '2026-10-19T13:27:31.889512', deleted_at: null, google_subject: null },
      { id: 2, name: null, email: 'pro.test@gmail.com', password_hash: '$2b$10$zyxwvutsrqponmlkjihgfe', role: 'owner', created_at: '2026-10-23T11:09:13.918069', updated_at: '2026-10-23T11:09:13.918069', deleted_at: null, google_subject: '108450318588087000000' },
    ],
    team_members: [
      { id: 1, user_id: 1, team_id: 1, role: 'owner', joined_at: '2026-10-19T13:27:31.953107' },
      { id: 2, user_id: 2, team_id: 2, role: 'owner', joined_at: '2026-10-23T11:09:14.193468' },
    ],
    agents: [{ id: 164, name: 'tri', role: 'Classe les e-mails.', status: 'active', prompt_version: 1, kill_switch: false, created_at: '2026-10-23T11:10:09.316412', updated_at: '2026-10-23T11:10:09.316412', profile: 'prudent' }],
    agent_budget: [{ id: 410, agent_id: 164, team_id: 2, day: '2026-10-24', calls: 200, spent_cents: 0 }],
    business_profiles: [{ team_id: 2, trade: 'Photographe', city: 'Lyon', tone: 'chaleureux', reply_email: 'pro.test@gmail.com', updated_at: '2026-10-23T11:09:14.023776', evaluation: {} }],
    templates: [{ id: 3, team_id: 2, name: 'Première réponse', kind: 'reponse', subject: 'Votre mariage', body: 'Bonjour {{prenoms}}', created_at: '2026-10-23T11:09:14.180129' }],
    leads: [{ id: 7, team_id: 2, couple_name: 'Julie & Paul', email: 'julie@exemple.fr', wedding_date: '2027-06-14', guests: 120, message: 'Bonjour', source: 'email', status: 'repondu', date_conflict: false, follow_up_count: 0, created_at: '2026-10-23T12:20:17.219526', updated_at: '2026-10-23T14:20:46.575' }],
    lead_messages: [{ id: 26, team_id: 2, lead_id: 7, kind: 'sent', subject: 'Merci', body: 'Bonjour Julie', ai_generated: true, is_follow_up: false, created_at: '2026-10-23T14:20:46.628731' }],
    notifications: [{ id: 6, team_id: 2, lead_id: 7, type: 'draft', title: 'Réponse prête', body: 'Julie & Paul', status: 'done', created_at: '2026-10-23T12:20:17.347694', updated_at: '2026-10-23T14:20:46.763' }],
    constitution_violations: [{ id: 2, team_id: 2, agent_id: 164, run_id: 209, rule_id: 'ARTICLE 13', severity: 'info', action_taken: 'corrected', detail: { message: 'Date inconnue.' }, created_at: '2026-10-23T17:49:43.20534' }],
    activity_logs: [{ id: 10, team_id: 2, user_id: 2, action: 'SIGN_UP', timestamp: '2026-10-23T11:09:14.216999', ip_address: null }],
  },
};
