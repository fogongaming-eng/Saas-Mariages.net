package fr.aumatly.app

import android.content.Context

/** Réglages de l'application : adresse d'Aumatly, accès du téléphone (révocable depuis l'espace web). */
class Prefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("aumatly", Context.MODE_PRIVATE)

    var server: String?
        get() = sp.getString("server", null)
        set(value) = sp.edit().putString("server", value).apply()

    var token: String?
        get() = sp.getString("token", null)
        set(value) = sp.edit().putString("token", value).apply()

    var teamName: String?
        get() = sp.getString("team", null)
        set(value) = sp.edit().putString("team", value).apply()

    var lastSync: Long
        get() = sp.getLong("last_sync", 0L)
        set(value) = sp.edit().putLong("last_sync", value).apply()

    /** L'accès a été retiré depuis l'espace web : il faut relier le téléphone à nouveau. */
    var revoked: Boolean
        get() = sp.getBoolean("revoked", false)
        set(value) = sp.edit().putBoolean("revoked", value).apply()

    /** Identifiant de cet appareil dans l'équipe (récupéré depuis le serveur). */
    var deviceId: Int
        get() = sp.getInt("device_id", -1)
        set(value) = sp.edit().putInt("device_id", value).apply()

    /** Transfert d'appel inter-appareils (désactivé par défaut). */
    var callTransferEnabled: Boolean
        get() = sp.getBoolean("call_transfer_enabled", false)
        set(value) = sp.edit().putBoolean("call_transfer_enabled", value).apply()

    /** Décrocher sur l'ordinateur (désactivé par défaut). */
    var answerOnPCEnabled: Boolean
        get() = sp.getBoolean("answer_on_pc_enabled", false)
        set(value) = sp.edit().putBoolean("answer_on_pc_enabled", value).apply()

    val paired: Boolean
        get() = !server.isNullOrBlank() && !token.isNullOrBlank() && !revoked

    fun clear() = sp.edit().clear().apply()
}
