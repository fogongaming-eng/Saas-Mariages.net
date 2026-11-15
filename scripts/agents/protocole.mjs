// Protocole Paperclip donné à chaque agent dans ses consignes mêmes (décision du 15 nov. 2026, après le premier banc
// d'essai réel) : le travail était fait et vérifié, mais l'agent, sur le modèle local, ne savait pas fermer sa tâche.
// La compétence « paperclip » de Paperclip (près de 800 lignes en anglais) est trop longue pour lui ; il a inventé des
// commandes puis lancé « npx paperclip@latest », un paquet npm sans rapport avec Paperclip. D'où : quelques commandes
// curl exactes, avec les variables que Paperclip fournit à chaque séance, et l'interdiction d'installer quoi que ce soit.
export const PROTOCOLE_PAPERCLIP = `# Paperclip : prendre ta tâche et en rendre compte (obligatoire)

Tu parles à Paperclip avec curl et les variables déjà fournies à chaque séance : $PAPERCLIP_API_URL, $PAPERCLIP_API_KEY,
$PAPERCLIP_RUN_ID, $PAPERCLIP_AGENT_ID et $PAPERCLIP_TASK_ID (la tâche de ce réveil). Il n’existe pas d’autre outil :
n’installe jamais rien pour parler à Paperclip (ni npx, ni npm, ni pip, ni brew).

1. Avant de travailler, prends la tâche :

curl -s -X POST "$PAPERCLIP_API_URL/api/issues/$PAPERCLIP_TASK_ID/checkout" -H "Authorization: Bearer $PAPERCLIP_API_KEY" -H "X-Paperclip-Run-Id: $PAPERCLIP_RUN_ID" -H "Content-Type: application/json" -d "{\\"agentId\\":\\"$PAPERCLIP_AGENT_ID\\",\\"expectedStatuses\\":[\\"todo\\",\\"backlog\\",\\"blocked\\",\\"in_review\\"]}"

2. Travail fait et vérifié : ferme la tâche avec ton compte rendu.

curl -s -X PATCH "$PAPERCLIP_API_URL/api/issues/$PAPERCLIP_TASK_ID" -H "Authorization: Bearer $PAPERCLIP_API_KEY" -H "X-Paperclip-Run-Id: $PAPERCLIP_RUN_ID" -H "Content-Type: application/json" -d '{"status":"done","comment":"Ce que j’ai fait, et comment je l’ai vérifié."}'

3. Impossible de finir : la même commande avec "status":"blocked" et la raison précise dans "comment".

Dans le commentaire, écris l’apostrophe ’ (jamais ' qui couperait la commande). La réponse renvoie la tâche enregistrée :
vérifie que son "status" est bien celui demandé. Sans $PAPERCLIP_TASK_ID, tes tâches sont ici :
curl -s "$PAPERCLIP_API_URL/api/agents/me/inbox-lite" -H "Authorization: Bearer $PAPERCLIP_API_KEY"
`;
