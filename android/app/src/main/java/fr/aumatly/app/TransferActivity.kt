package fr.aumatly.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Alerte affichée sur l'appareil destinataire quand un appel est transféré depuis un autre appareil.
 * Affiche les détails du client et permet d'ouvrir la fiche complète.
 */
class TransferActivity : AppCompatActivity() {

    companion object {
        private const val EXTRA_TRANSFER_ID = "transferId"
        private const val EXTRA_NUMBER = "numero"
        private const val EXTRA_NAME = "nom"
        private const val EXTRA_LABEL = "ligne"
        private const val EXTRA_LEAD_ID = "leadId"
        private const val EXTRA_FROM = "fromDevice"

        fun intent(
            context: Context,
            transferId: Int,
            number: String,
            name: String,
            label: String,
            leadId: Int,
            fromDevice: String
        ): Intent =
            Intent(context, TransferActivity::class.java)
                .putExtra(EXTRA_TRANSFER_ID, transferId)
                .putExtra(EXTRA_NUMBER, number)
                .putExtra(EXTRA_NAME, name)
                .putExtra(EXTRA_LABEL, label)
                .putExtra(EXTRA_LEAD_ID, leadId)
                .putExtra(EXTRA_FROM, fromDevice)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_transfer)

        val transferId = intent.getIntExtra(EXTRA_TRANSFER_ID, 0)
        val number = intent.getStringExtra(EXTRA_NUMBER) ?: ""
        val name = intent.getStringExtra(EXTRA_NAME) ?: ""
        val label = intent.getStringExtra(EXTRA_LABEL) ?: ""
        val leadId = intent.getIntExtra(EXTRA_LEAD_ID, 0)
        val fromDevice = intent.getStringExtra(EXTRA_FROM) ?: ""

        findViewById<TextView>(R.id.transfer_from).text = getString(R.string.transfer_received_body, fromDevice)
        findViewById<TextView>(R.id.transfer_number).text = Phone.format(number)
        findViewById<TextView>(R.id.transfer_name).text = name
        findViewById<TextView>(R.id.transfer_label).text = label

        findViewById<Button>(R.id.transfer_view).setOnClickListener {
            // Ouvre la fiche complète du client
            val prefs = Prefs(this)
            val server = prefs.server
            val token = prefs.token
            if (server == null || token == null || leadId <= 0) {
                finish()
                return@setOnClickListener
            }
            // Récupère le Caller depuis l'annuaire ou l'API pour ouvrir DetailActivity
            val caller = Directory.lookup(this, number)
            if (caller != null) {
                startActivity(DetailActivity.intent(this, number, caller))
            } else {
                // Appelle l'API pour identifier le client
                // Pour simplifier, on ouvre quand même DetailActivity avec un Caller minimal
                startActivity(DetailActivity.intent(this, number, Caller(leadId, name, label, number)))
            }
            markDeliveredAndFinish(transferId)
        }

        findViewById<Button>(R.id.transfer_dismiss).setOnClickListener {
            markDeliveredAndFinish(transferId)
        }
    }

    private fun markDeliveredAndFinish(transferId: Int) {
        val server = Prefs(this).server
        val token = Prefs(this).token
        if (server == null || token == null) {
            finish()
            return
        }
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                try {
                    Api.request(server, "/api/appels/transferts?id=$transferId", "POST", token, null, 8000)
                } catch (_: Exception) { }
            }
            finish()
        }
    }
}
