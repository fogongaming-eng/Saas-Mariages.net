package fr.aumatly.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager

/**
 * Suit l'appel en cours (autorisation « téléphone ») : le bandeau reste pendant la communication et
 * disparaît au raccroché. Android peut annoncer « au repos » avant même la sonnerie : on attend
 * d'avoir vu l'appel sonner ou être pris avant de considérer qu'il est terminé.
 */
object CallStateWatcher {
    private var stop: (() -> Unit)? = null

    fun watch(context: Context, onEnded: () -> Unit) {
        stop?.invoke()
        stop = null
        if (context.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) return
        val telephony = context.getSystemService(TelephonyManager::class.java) ?: return
        var active = false
        val handle: (Int) -> Unit = { state ->
            when (state) {
                TelephonyManager.CALL_STATE_RINGING, TelephonyManager.CALL_STATE_OFFHOOK -> {
                    active = true
                }
                TelephonyManager.CALL_STATE_IDLE -> {
                    if (active) {
                        stop?.invoke()
                        stop = null
                        onEnded()
                    }
                }
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val callback = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                    override fun onCallStateChanged(state: Int) = handle(state)
                }
                telephony.registerTelephonyCallback(context.mainExecutor, callback)
                stop = { telephony.unregisterTelephonyCallback(callback) }
            } else {
                @Suppress("DEPRECATION")
                val listener = object : PhoneStateListener() {
                    @Deprecated("Remplacé par TelephonyCallback à partir d'Android 12")
                    override fun onCallStateChanged(state: Int, phoneNumber: String?) = handle(state)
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
}
