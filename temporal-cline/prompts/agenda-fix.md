Mission de correction sur l'Agenda. Fichiers : components/app/google-agenda.tsx et app/(app)/dashboard/agenda/page.tsx.

Règles générales :
- Idempotence : avant chaque correctif, vérifie s'il est déjà appliqué dans le fichier ; si oui, ne le réapplique pas.
- Ne touche à rien d'autre que ces deux fichiers.
- Si components/app/google-agenda.tsx n'existe pas, ou ne contient pas de composant d'agenda avec vues Mois/Semaine/Jour, ARRÊTE-TOI : ne crée aucun fichier et explique ce que tu as trouvé à la place.

1. FUSEAU LOCAL vs UTC (google-agenda.tsx)
   - Ajoute au niveau module les helpers toInputDate(d: Date) → 'YYYY-MM-DD' en heure locale, et parseLocalDate(s: string) → new Date(y, m-1, d).
   - Remplace date.toISOString().split('T')[0] par toInputDate(date).
   - Dans handleCreateSubmit, crée start et end avec parseLocalDate(formDate), puis setHours.

2. ALIGNEMENT DES HEURES (VUE SEMAINE UNIQUEMENT)
   - En-tête sticky des jours : classes "h-16 flex flex-col justify-center items-center" (garde sticky, z-20, fond, bordure).
   - Tout en haut de la colonne des heures de la vue Semaine : <div className="h-16 border-b border-white/10 flex-shrink-0" />.
   - Ne modifie PAS la colonne des heures de la vue Jour.

3. PERSISTANCE
   - Remplace `if (mounted && events.length > 0)` par `if (mounted)`.

4. COMPTEUR "+N AUTRES" (VUE MOIS)
   - Condition `dayEvents.length > 2`, affichage `+{dayEvents.length - 2} autres`.

5. NETTOYAGE ET SÉCURITÉ
   - Supprime les imports CalendarIcon et AlertCircle.
   - Raccourcis clavier : dans handleKeyDown, traite d'abord Escape (ferme modale + selectedEvent, puis return), ensuite `if (isModalOpen || selectedEvent) return;`, ensuite le test INPUT/TEXTAREA/SELECT. Passe [isModalOpen, selectedEvent] en dépendances du useEffect.
   - Remplace TOUS les toLocaleTimeString([], …) (cartes semaine, modale de détail, etc.) par toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }). Vérifie avec une recherche qu'il n'en reste aucun.
   - handleCreateSubmit : si end <= start, ne crée rien et affiche « L'heure de fin doit être après l'heure de début » dans la modale (state formError, remis à '' à l'ouverture de la modale).

6. PAGE AGENDA (page.tsx)
   - Supprime le badge « Synchronisé avec Google Calendar ».
   - Reformule le paragraphe sous le titre et la metadata.description sans mentionner de synchronisation Google (ex. « Planning des dates de mariage, rendez-vous et dates bloquées »).

7. VÉRIFICATION
   - Exécute `npm run build`. Si ça échoue, corrige uniquement ce qui est lié à tes modifications et relance. Termine par un résumé des fichiers modifiés et du résultat du build.
