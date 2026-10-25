package fr.aumatly.app

import android.content.Context
import org.json.JSONObject
import java.io.File

/** Un couple reconnu : la ligne grise sous le numéro et l'accès à sa fiche. */
data class Caller(val leadId: Int, val name: String, val label: String, val number: String)

/**
 * Annuaire des couples de l'espace (numéro → nom), gardé sur le téléphone : le nom s'affiche
 * instantanément quand ça sonne, même sans réseau. Mis à jour toutes les 30 minutes et à l'ouverture.
 */
object Directory {
    private const val FILE = "annuaire.json"

    @Volatile
    private var cache: Map<String, Caller>? = null

    fun parse(json: JSONObject): Map<String, Caller> {
        val entries = json.optJSONArray("entries") ?: return emptyMap()
        val out = HashMap<String, Caller>(entries.length())
        for (i in 0 until entries.length()) {
            val entry = entries.optJSONObject(i) ?: continue
            val number = Phone.toE164(entry.optString("number")) ?: continue
            out[number] = Caller(
                leadId = entry.optInt("leadId"),
                name = entry.optString("name"),
                label = entry.optString("label"),
                number = number,
            )
        }
        return out
    }

    /** Couple renvoyé par l'API (« caller » de /api/appels/evenement ou /identifier). */
    fun callerFrom(json: JSONObject?, number: String): Caller? {
        if (json == null) return null
        val leadId = json.optInt("leadId", 0)
        if (leadId <= 0) return null
        return Caller(leadId, json.optString("name"), json.optString("label"), number)
    }

    fun load(context: Context): Map<String, Caller> {
        cache?.let { return it }
        val file = File(context.filesDir, FILE)
        val parsed = if (file.exists()) runCatching { parse(JSONObject(file.readText())) }.getOrDefault(emptyMap()) else emptyMap()
        cache = parsed
        return parsed
    }

    fun lookup(context: Context, number: String): Caller? {
        val e164 = Phone.toE164(number) ?: return null
        return load(context)[e164]
    }

    fun size(context: Context): Int = load(context).size

    /** Télécharge l'annuaire de l'espace. Lève ApiException (401 = accès retiré). */
    fun sync(context: Context): Int {
        val prefs = Prefs(context)
        val server = prefs.server ?: return 0
        val token = prefs.token ?: return 0
        val json = Api.request(server, "/api/appels/annuaire", token = token, timeoutMs = 15000)
        val parsed = parse(json)
        val file = File(context.filesDir, FILE)
        val temp = File(context.filesDir, "$FILE.tmp")
        temp.writeText(json.toString())
        temp.renameTo(file)
        cache = parsed
        prefs.lastSync = System.currentTimeMillis()
        return parsed.size
    }

    fun clear(context: Context) {
        File(context.filesDir, FILE).delete()
        cache = emptyMap()
    }
}
