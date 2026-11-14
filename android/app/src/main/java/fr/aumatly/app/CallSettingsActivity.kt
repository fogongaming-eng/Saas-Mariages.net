package fr.aumatly.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.CompoundButton
import android.widget.ListView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Paramètres des appels : activer/désactiver le transfert inter-appareils et le décrochage
 * sur ordinateur. Choisit aussi les appareils autorisés à recevoir les transferts.
 */
class CallSettingsActivity : AppCompatActivity() {

    companion object {
        fun intent(context: Context): Intent = Intent(context, CallSettingsActivity::class.java)
    }

    private lateinit var prefs: Prefs
    private var devices: List<DeviceInfo> = emptyList()
    private var selectedDeviceIds: MutableSet<Int> = mutableSetOf()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_call_settings)
        prefs = Prefs(this)

        findViewById<Switch>(R.id.switch_transfer).apply {
            isChecked = prefs.callTransferEnabled
            setOnCheckedChangeListener { _, checked -> prefs.callTransferEnabled = checked }
        }

        findViewById<Switch>(R.id.switch_answer_pc).apply {
            isChecked = prefs.answerOnPCEnabled
            setOnCheckedChangeListener { _, checked -> prefs.answerOnPCEnabled = checked }
        }

        val server = prefs.server
        val token = prefs.token
        if (server == null || token == null) {
            findViewById<TextView>(R.id.settings_status).text = "Appareil non relié."
            findViewById<ListView>(R.id.settings_list).visibility = View.GONE
            return
        }

        // Récupère l'ID de cet appareil
        lifecycleScope.launch {
            val meResult = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/appareil/courant", token = token, timeoutMs = 8000) }
            }
            meResult.onSuccess { json ->
                val id = json.optInt("deviceId", -1)
                if (id > 0) prefs.deviceId = id
            }

            // Liste les appareils de l'équipe pour sélection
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
                        val label = obj.optString("label", "Appareil")
                        list.add(DeviceInfo(id, label))
                    }
                }
                devices = list
                runOnUiThread { renderDevices() }
            }
            listResult.onFailure { error ->
                runOnUiThread {
                    Toast.makeText(this@CallSettingsActivity, "Impossible de charger les appareils.", Toast.LENGTH_SHORT).show()
                }
            }
        }

        findViewById<Button>(R.id.settings_close).setOnClickListener { finish() }
    }

    private fun renderDevices() {
        val list = findViewById<ListView>(R.id.settings_list)
        val empty = findViewById<TextView>(R.id.settings_empty)
        val currentId = prefs.deviceId

        val others = devices.filter { it.id != currentId }
        if (others.isEmpty()) {
            list.visibility = View.GONE
            empty.visibility = View.VISIBLE
            return
        }
        list.visibility = View.VISIBLE
        empty.visibility = View.GONE
        list.adapter = SettingsDeviceAdapter(others)
    }

    private inner class SettingsDeviceAdapter(private val items: List<DeviceInfo>) : BaseAdapter() {
        override fun getCount() = items.size
        override fun getItemId(position: Int) = position.toLong()
        override fun getItem(position: Int) = items[position]

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val view = convertView ?: LayoutInflater.from(this@CallSettingsActivity)
                .inflate(R.layout.row_settings_device, parent, false)
            val item = items[position]

            view.findViewById<TextView>(R.id.settings_device_label).text = item.label
            val check = view.findViewById<Switch>(R.id.settings_device_check)
            check.isChecked = selectedDeviceIds.contains(item.id)
            check.setOnCheckedChangeListener { _, checked ->
                if (checked) selectedDeviceIds += item.id else selectedDeviceIds -= item.id
            }
            return view
        }
    }
}

private data class DeviceInfo(val id: Int, val label: String)
