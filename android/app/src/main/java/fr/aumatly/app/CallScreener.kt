package fr.aumatly.app

import android.telecom.Call
import android.telecom.CallScreeningService

/**
 * Appelé par Android à chaque appel entrant d'un numéro absent des contacts du téléphone (rôle
 * « identification d'appel »). Aumatly ne bloque ni ne filtre jamais rien : l'appel est laissé passer
 * immédiatement, puis le nom du couple est affiché par-dessus l'écran d'appel.
 */
class CallScreener : CallScreeningService() {
    override fun onScreenCall(callDetails: Call.Details) {
        respondToCall(callDetails, CallResponse.Builder().build())
        if (callDetails.callDirection != Call.Details.DIRECTION_INCOMING) return
        val raw = callDetails.handle?.schemeSpecificPart ?: return
        CallerId.onIncoming(applicationContext, raw)
    }
}
