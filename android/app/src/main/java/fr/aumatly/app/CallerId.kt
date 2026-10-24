package fr.aumatly.app

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Orchestration d'un appel entrant : annuaire local d'abord (instantané), puis Aumatly (à jour). */
object CallerId {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    fun onIncoming(context: Context, raw: String) {
        val app = context.applicationContext
        val prefs = Prefs(app)
        if (!prefs.paired) return
        val number = Phone.toE164(raw) ?: raw
        val cached = Directory.lookup(app, number)
        if (cached != null) show(app, number, cached)
        CallStateWatcher.watch(app) { ended(app, number) }

        scope.launch {
            // Une seule requête : signale l'appel (alerte sur l'ordinateur) et renvoie le couple à jour.
            val fresh = withContext(Dispatchers.IO) { report(app, number, "sonne") }
            if (fresh != null && fresh != cached) show(app, number, fresh)
        }
    }

    fun show(context: Context, number: String, caller: Caller) {
        Overlay.show(context, number, caller)
        Notifications.incoming(context, number, caller)
    }

    private fun ended(context: Context, number: String) {
        Overlay.hide(context)
        scope.launch { withContext(Dispatchers.IO) { report(context, number, "termine") } }
    }

    /** POST /api/appels/evenement. Ne lève jamais (réseau absent = annuaire local seulement). */
    private fun report(context: Context, number: String, state: String): Caller? {
        val prefs = Prefs(context)
        val server = prefs.server ?: return null
        val token = prefs.token ?: return null
        return try {
            val body = JSONObject().put("numero", number).put("etat", state)
            val json = Api.request(server, "/api/appels/evenement", "POST", token, body, timeoutMs = 4000)
            Directory.callerFrom(json.optJSONObject("caller"), number)
        } catch (error: ApiException) {
            if (error.status == 401) prefs.revoked = true
            null
        } catch (error: Exception) {
            null
        }
    }
}
