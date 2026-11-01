---
name: aumatly-signaux
description: Lire les signaux réels d'Aumatly (usage, retours des prestataires, erreurs) et répondre aux retours. À utiliser pour décider des priorités.
---

# Lire les signaux

```bash
curl -s -H "Authorization: Bearer $AUMATLY_AGENTS_TOKEN" "$AUMATLY_URL/api/agents/signaux"
```

`AUMATLY_URL` (adresse d'Aumatly) et `AUMATLY_AGENTS_TOKEN` (même valeur que `AGENTS_API_TOKEN` côté Aumatly) sont fournis par l'environnement de l'agent. S'ils manquent ou si la réponse est 401, dis-le dans ta tâche et demande au fondateur de les renseigner : ne fabrique jamais de chiffres.

Contenu (7 derniers jours sauf mention) :

- `espaces` : total, actifs, nouveaux.
- `demandes` : reçues, répondues, signées, par source, délai médian de première réponse sur 30 jours (minutes).
- `google` : comptes reliés, avec Gmail, à reconnecter ; état des boîtes triées (`operationnelle`, `en_cours`, `a_reconnecter`, `erreur`), boîtes triées dans l'heure, messages d'erreur du tri (nettoyés) avec le nombre de boîtes touchées.
- `ia` : fournisseur, exécutions, échecs, coût (centimes), escalades ouvertes, règles de la constitution déclenchées, brouillons, envois.
- `devis` : devis créés par statut. `mariagesNet` : envois du robot par statut. `telephone` : téléphones reliés, appels reçus, appels reconnus (couple identifié).
- `retours` : nombre ouverts et derniers messages des prestataires (adresses et téléphones retirés).
- `erreurs` : erreurs serveur regroupées (route, type, message nettoyé, nombre, première et dernière fois).
- `version` : commit déployé et environnement.

# Lire les signaux comme un dirigeant

- Comptes « à reconnecter », boîtes en erreur ou aucune boîte triée dans l'heure : des prestataires ne reçoivent plus leurs demandes → priorité absolue.
- Délai médian de réponse qui monte : les brouillons ou les notifications ne remplissent pas leur rôle.
- Brouillons beaucoup plus nombreux que les envois : la qualité des réponses ne convainc pas.
- Escalades ou règles de la constitution déclenchées : un garde-fou travaille, comprends pourquoi avant d'y toucher.
- Une erreur qui revient : tâche de correction avec la route et le message.

# Répondre à un retour

```bash
curl -s -X PATCH -H "Authorization: Bearer $AUMATLY_AGENTS_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"pris_en_charge","note":"Merci, nous y travaillons."}' "$AUMATLY_URL/api/agents/retours/<id>"
```

Statuts : `pris_en_charge`, `livre` (note obligatoire, visible par le prestataire : « Disponible : … »), `refuse` (note obligatoire, explication polie). Le prestataire voit le statut et la note dans « Une idée ? Un souci ? ».

# Confidentialité

Les signaux ne contiennent ni nom de couple, ni adresse, ni contenu Gmail, ni nom d'espace. Ne recopie jamais un retour de prestataire hors des tâches internes, et retire toute donnée personnelle qu'un prestataire aurait écrite par erreur.
