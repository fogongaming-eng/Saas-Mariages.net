package fr.aumatly.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Choisit l'appareil destinataire d'un transfert d'appel :
 * affiche les appareils reliés à l'équipe et envoie les détails du client vers celui sélectionné.
 */
class SendToDeviceActivity : AppCompatActivity() {

    companion object {
        private const val EXTRA_NUMBER = "numero"
        private const val EXTRA_LEAD_ID = "leadId"

        fun intent(context: Context, number: String, leadId: Int): Intent =
            Intent(context, SendToDeviceActivity::class.java)
                .putExtra(EXTRA_NUMBER, number)
                .putExtra(EXTRA_LEAD_ID, leadId)
    }

    private lateinit var prefs: Prefs
    private var devices: List<DeviceInfo> = emptyList()
    private var number: String = ""
    private var leadId: Int = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_send_to_device)
        prefs = Prefs(this)
        number = intent.getStringExtra(EXTRA_NUMBER) ?: ""
        leadId = intent.getIntExtra(EXTRA_LEAD_ID, 0)

        findViewById<Button>(R.id.send_close).setOnClickListener { finish() }

        val server = prefs.server
        val token = prefs.token
        if (server == null || token == null) {
            Toast.makeText(this, "Appareil non relié.", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        lifecycleScope.launch {
            // 1. Récupère l'identifiant de cet appareil pour ne pas le proposer comme cible.
            var myDeviceId = -1
            val meResult = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/appareil/courant", token = token, timeoutMs = 8000) }
            }
            meResult.onSuccess { json ->
                myDeviceId = json.optInt("deviceId", -1)
            }

            // 2. Liste les appareils de l'équipe.
            val listResult = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/appareils", token = token, timeoutMs = 8000) }
            }
            listResult.onSuccess { json ->
                val arr = json.optJSONArray("devices")
                val list = mutableListOf<DeviceInfo>()
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val id = obj.optInt("id")
                        if (id == myDeviceId) continue // ne pas proposer cet appareil
                        val label = obj.optString("label", "Appareil")
                        // Une date absente arrive en JSON null : jamais affichée « null ».
                        val lastUsed = if (obj.isNull("lastUsedAt")) "" else obj.optString("lastUsedAt", "")
                        list.add(DeviceInfo(id, label, lastUsed))
                    }
                }
                devices = list
                runOnUiThread { renderList() }
            }
            listResult.onFailure { error ->
                runOnUiThread {
                    Toast.makeText(this@SendToDeviceActivity, "Impossible de charger les appareils.", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun renderList() {
        val list = findViewById<ListView>(R.id.send_list)
        val empty = findViewById<TextView>(R.id.send_empty)
        val currentId = prefs.deviceId ?: -1

        val filtered = devices.filter { it.id != currentId }
        if (filtered.isEmpty()) {
            list.visibility = View.GONE
            empty.visibility = View.VISIBLE
            return
        }
        list.visibility = View.VISIBLE
        empty.visibility = View.GONE
        list.adapter = DeviceAdapter(filtered)
    }

    /** « il y a 5 min », comme ailleurs dans l'application ; la date brute si elle est illisible. */
    private fun lastUsedText(iso: String): String =
        runCatching { Ago.format(java.time.Instant.parse(iso).toEpochMilli()) }.getOrDefault(iso)

    private inner class DeviceAdapter(private val items: List<DeviceInfo>) : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItemId(position: Int) = position.toLong()
        override fun getItem(position: Int) = items[position]

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val view = convertView ?: LayoutInflater.from(this@SendToDeviceActivity)
                .inflate(R.layout.row_send_device, parent, false)
            val item = items[position]

            view.findViewById<TextView>(R.id.device_label).text = item.label
            view.findViewById<TextView>(R.id.device_status).text = if (item.lastUsed.isNotBlank()) "Dernière utilisation : ${lastUsedText(item.lastUsed)}" else "Jamais utilisé"

            val sendBtn = view.findViewById<Button>(R.id.device_send)
            sendBtn.setOnClickListener {
                sendToDevice(item.id)
            }
            return view
        }
    }

    private fun sendToDevice(toDeviceId: Int) {
        val server = prefs.server ?: return
        val token = prefs.token ?: return

        lifecycleScope.launch {
            val body = JSONObject()
                .put("numero", number)
                .put("toDeviceId", toDeviceId)
            if (leadId > 0) body.put("leadId", leadId)

            val result = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/transferer", "POST", token, body, timeoutMs = 8000) }
            }
            result.onSuccess {
                runOnUiThread {
                    Toast.makeText(this@SendToDeviceActivity, "Transfert envoyé.", Toast.LENGTH_SHORT).show()
                    setResult(RESULT_OK)
                    finish()
                }
            }
            result.onFailure { error ->
                runOnUiThread {
                    Toast.makeText(this@SendToDeviceActivity, "Échec du transfert.", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }
}
