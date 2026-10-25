---
name: aumatly-signaux
description: Lire les signaux réels d'Aumatly (usage, retours des prestataires, erreurs) et répondre aux retours. À utiliser pour décider des priorités.
---

# Lire les signaux

```bash
curl -s -H "Authorization: Bearer $AUMATLY_AGENTS_TOKEN" "$AUMATLY_URL/api/agents/signaux"
```

`AUMATLY_URL` (adresse publique d'Aumatly) et `AUMATLY_AGENTS_TOKEN` (même valeur que `AGENTS_API_TOKEN` côté Aumatly) sont fournis par l'environnement de l'agent. S'ils manquent, dis-le dans ta tâche et demande au fondateur de les renseigner : ne fabrique jamais de chiffres.

Contenu (7 derniers jours sauf mention) : `espaces` (total, actifs, nouveaux), `demandes` (reçues, répondues, signées, par source, délai médian de première réponse sur 30 jours), `google` (comptes reliés, à reconnecter, relevés dans l'heure), `ia` (fournisseur, brouillons, envois), `devis`, `telephone`, `retours` (ouverts, derniers messages des prestataires), `erreurs` (route, type, message nettoyé, nombre), `version` (commit déployé).

# Lire les signaux comme un dirigeant

- Comptes « à reconnecter » ou relevés absents : des prestataires ne reçoivent plus leurs demandes → priorité absolue.
- Délai médian de réponse qui monte : les brouillons ou les notifications ne remplissent pas leur rôle.
- Brouillons beaucoup plus nombreux que les envois : la qualité des réponses ne convainc pas.
- Une erreur qui revient : tâche de correction avec la route et le message.

# Répondre à un retour

```bash
curl -s -X PATCH -H "Authorization: Bearer $AUMATLY_AGENTS_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"pris_en_charge","note":"Merci, nous y travaillons."}' "$AUMATLY_URL/api/agents/retours/<id>"
```

Statuts : `pris_en_charge`, `livre` (note obligatoire, visible par le prestataire : « Disponible : … »), `refuse` (explication polie).

# Confidentialité

Les signaux ne contiennent ni nom de couple, ni adresse, ni contenu Gmail. Ne recopie jamais un retour de prestataire hors des tâches internes, et retire toute donnée personnelle qu'un prestataire aurait écrite par erreur.
