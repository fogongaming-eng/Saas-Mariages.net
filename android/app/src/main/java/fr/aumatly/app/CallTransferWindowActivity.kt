package fr.aumatly.app

import android.animation.ObjectAnimator
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.ImageButton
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
 * Fenêtre flottante de transfert d'appel pendant la communication.
 * Affiche les infos du client, liste des appareils destinataires avec bouton « Envoyer ».
 * Si l'utilisateur n'interagit pas, la fenêtre gigote légèrement toutes les 3 secondes
 * pour indiquer qu'une action est nécessaire.
 *
 * Ouvert depuis l'overlay d'appel (clic « Voir plus ») ou depuis la notification.
 */
class CallTransferWindowActivity : AppCompatActivity() {

    companion object {
        private const val EXTRA_NUMBER = "numero"
        private const val EXTRA_NAME = "nom"
        private const val EXTRA_LABEL = "ligne"
        private const val EXTRA_LEAD_ID = "leadId"

        fun intent(
            context: Context,
            number: String,
            name: String,
            label: String,
            leadId: Int
        ): Intent =
            Intent(context, CallTransferWindowActivity::class.java)
                .putExtra(EXTRA_NUMBER, number)
                .putExtra(EXTRA_NAME, name)
                .putExtra(EXTRA_LABEL, label)
                .putExtra(EXTRA_LEAD_ID, leadId)
    }

    private lateinit var prefs: Prefs
    private var devices: List<DeviceInfo> = emptyList()
    private var number: String = ""
    private var name: String = ""
    private var label: String = ""
    private var leadId: Int = 0

    private var shakeJob: kotlinx.coroutines.Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Thème Dialog pour une fenêtre flottante qui ne prend pas tout l'écran
        setTheme(R.style.Theme_Aumatly_Dialog)
        setContentView(R.layout.dialog_call_transfer)
        prefs = Prefs(this)
        number = intent.getStringExtra(EXTRA_NUMBER) ?: ""
        name = intent.getStringExtra(EXTRA_NAME) ?: ""
        label = intent.getStringExtra(EXTRA_LABEL) ?: ""
        leadId = intent.getIntExtra(EXTRA_LEAD_ID, 0)

        findViewById<TextView>(R.id.call_window_number).text = Phone.format(number)
        findViewById<TextView>(R.id.call_window_name).text = name
        findViewById<TextView>(R.id.call_window_label).text = label

        findViewById<ImageButton>(R.id.call_window_close).setOnClickListener { finish() }

        findViewById<Button>(R.id.call_window_open).setOnClickListener {
            val caller = Directory.Caller(leadId, name, label, number)
            startActivity(DetailActivity.intent(this, number, caller))
            finish()
        }

        val server = prefs.server
        val token = prefs.token
        if (server == null || token == null || !prefs.callTransferEnabled) {
            findViewById<ListView>(R.id.call_window_devices).visibility = View.GONE
            findViewById<TextView>(R.id.call_window_hint).visibility = View.GONE
            return
        }

        lifecycleScope.launch {
            val listResult = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/appareils", token = token, timeoutMs = 8000) }
            }
            listResult.onSuccess { json ->
                val arr = json.optJSONArray("devices")
                val list = mutableListOf<DeviceInfo>()
                val currentId = prefs.deviceId
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val id = obj.optInt("id")
                        if (id == currentId) continue
                        val labelDev = obj.optString("label", "Appareil")
                        list.add(DeviceInfo(id, labelDev))
                    }
                }
                devices = list
                runOnUiThread { renderDevices() }
            }
            listResult.onFailure { _ -> }
        }

        // Animation de shake toutes les 3 secondes si transfert activé
        startShakeAnimation()
    }

    private fun renderDevices() {
        val list = findViewById<ListView>(R.id.call_window_devices)
        if (devices.isEmpty()) {
            list.visibility = View.GONE
            return
        }
        list.visibility = View.VISIBLE
        list.adapter = DeviceAdapter(devices)
    }

    private inner class DeviceAdapter(private val items: List<DeviceInfo>) : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItemId(position: Int) = position.toLong()
        override fun getItem(position: Int) = items[position]

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val view = convertView ?: LayoutInflater.from(this@CallTransferWindowActivity)
                .inflate(R.layout.row_send_device, parent, false)
            val item = items[position]

            view.findViewById<TextView>(R.id.device_label).text = item.label
            view.findViewById<TextView>(R.id.device_status).text = "Recevoir les infos client"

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
            val body = org.json.JSONObject()
                .put("numero", number)
                .put("toDeviceId", toDeviceId)
            if (leadId > 0) body.put("leadId", leadId)

            val result = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/transferer", "POST", token, body, timeoutMs = 8000) }
            }
            result.onSuccess {
                runOnUiThread {
                    stopShakeAnimation()
                    Toast.makeText(this@CallTransferWindowActivity, "Transfert envoyé vers ${devices.find { it.id == toDeviceId }?.label ?: "l'appareil"}.", Toast.LENGTH_SHORT).show()
                    finish()
                }
            }
            result.onFailure { _ ->
                runOnUiThread { Toast.makeText(this@CallTransferWindowActivity, "Échec du transfert.", Toast.LENGTH_SHORT).show() }
            }
        }
    }

    /** Lance l'animation de shake (gigotement) toutes les 3 secondes. */
    private fun startShakeAnimation() {
        shakeJob = lifecycleScope.launch {
            while (isActive) {
                kotlinx.coroutines.delay(3000L)
                if (!isActive) break
                runOnUiThread {
                    val anim = ObjectAnimator.ofFloat(window.decorView, "translationX", -8f, 8f, -8f, 8f, 0f)
                    anim.duration = 400
                    anim.interpolator = LinearInterpolator()
                    anim.start()
                }
            }
        }
    }

    private fun stopShakeAnimation() {
        shakeJob?.cancel()
        shakeJob = null
    }

    override fun onDestroy() {
        stopShakeAnimation()
        super.onDestroy()
    }
}

private data class DeviceInfo(val id: Int, val label: String)
