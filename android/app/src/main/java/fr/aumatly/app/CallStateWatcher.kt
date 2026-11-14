package fr.aumatly.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Suit l’appel en cours (autorisation « téléphone »).
 * Détecte les appels entrants même quand le numéro est dans les contacts du téléphone :
 * dans ce cas Android n’appelle pas CallScreener, mais on peut toujours chercher le numéro
 * dans l’annuaire local et afficher le bandeau « Voir plus ».
 * Le bandeau reste pendant la communication et disparaît au raccroché.
 */
object CallStateWatcher {
    private var stop: (() -> Unit)? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var lastRingingNumber: String? = null

    fun watch(context: Context, onIdentified: ((String, Caller) -> Unit)? = null) {
        stop?.invoke()
        stop = null
        if (context.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) return
        val telephony = context.getSystemService(TelephonyManager::class.java) ?: return
        var active = false
        val handle: (Int, String?) -> Unit = { state, number ->
            val e164 = number?.let { Phone.toE164(it) }
            when (state) {
                TelephonyManager.CALL_STATE_RINGING -> {
                    active = true
                    lastRingingNumber = e164
                    e164?.let { num ->
                        Directory.lookup(context, num)?.let { caller ->
                            Notifications.incoming(context, num, caller)
                            onIdentified?.invoke(num, caller)
                        }
                    }
                }
                TelephonyManager.CALL_STATE_OFFHOOK -> {
                    active = true
                }
                TelephonyManager.CALL_STATE_IDLE -> {
                    if (active) {
                        active = false
                        lastRingingNumber?.let { num ->
                            Overlay.hide(context)
                            scope.launch {
                                withContext(Dispatchers.IO) { CallerId.report(context, num, "termine") }
                            }
                        }
                        lastRingingNumber = null
                        stop?.invoke()
                        stop = null
                    }
                }
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val callback = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                    override fun onCallStateChanged(state: Int) = handle(state, null)
                }
                telephony.registerTelephonyCallback(context.mainExecutor, callback)
                stop = { telephony.unregisterTelephonyCallback(callback) }
            } else {
                @Suppress("DEPRECATION")
                val listener = object : PhoneStateListener() {
                    @Deprecated("Remplacé par TelephonyCallback à partir d'Android 12")
                    override fun onCallStateChanged(state: Int, phoneNumber: String?) = handle(state, phoneNumber)
                }
                @Suppress("DEPRECATION")
                telephony.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
                @Suppress("DEPRECATION")
                stop = { telephony.listen(listener, PhoneStateListener.LISTEN_NONE) }
            }
        } catch (error: SecurityException) {
            stop = null
        }
    }

    fun stop() {
        stop?.invoke()
        stop = null
    }
}
