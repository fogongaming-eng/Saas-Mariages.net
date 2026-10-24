package fr.aumatly.app

import android.Manifest
import android.app.role.RoleManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.format.DateUtils
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.textfield.TextInputEditText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Écran principal : relier le téléphone à l'espace Aumatly (QR code ou code), puis activer, une par
 * une et en expliquant pourquoi, les trois autorisations nécessaires. Un bouton permet de voir le
 * bandeau tel qu'il apparaîtra lors d'un appel.
 */
private class Permission(
    val title: String,
    val description: String,
    val ok: Boolean,
    val optional: Boolean = false,
    val request: () -> Unit,
)

class MainActivity : AppCompatActivity() {
    private lateinit var prefs: Prefs

    private val roleRequest = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { refresh() }
    private val permissionRequest = registerForActivityResult(ActivityResultContracts.RequestPermission()) { refresh() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)
        findViewById<TextInputEditText>(R.id.pair_server).setText(prefs.server ?: BuildConfig.DEFAULT_SERVER)
        findViewById<Button>(R.id.pair_button).setOnClickListener { pair() }
        findViewById<Button>(R.id.sync_button).setOnClickListener { sync(manual = true) }
        findViewById<Button>(R.id.test_button).setOnClickListener { demo() }
        findViewById<Button>(R.id.unpair_button).setOnClickListener { confirmUnpair() }
        handleLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLink(intent)
    }

    override fun onResume() {
        super.onResume()
        refresh()
        if (prefs.paired && System.currentTimeMillis() - prefs.lastSync > 5 * 60 * 1000L) sync(manual = false)
    }

    /** aumatly://appairer?serveur=https://…&code=K7P2-9XQM (QR code ou page « appareil »). */
    private fun handleLink(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "aumatly" || data.host != "appairer") return
        val server = data.getQueryParameter("serveur")
        val code = data.getQueryParameter("code")
        if (!server.isNullOrBlank()) findViewById<TextInputEditText>(R.id.pair_server).setText(server)
        if (!code.isNullOrBlank()) {
            findViewById<TextInputEditText>(R.id.pair_code).setText(code)
            if (!server.isNullOrBlank()) pair()
        }
    }

    private fun pair() {
        val server = Api.normalizeServer(findViewById<TextInputEditText>(R.id.pair_server).text?.toString() ?: "")
        val code = findViewById<TextInputEditText>(R.id.pair_code).text?.toString()?.trim() ?: ""
        val error = findViewById<TextView>(R.id.pair_error)
        if (server.isBlank()) return showError("Indiquez l’adresse de votre espace Aumatly.")
        if (code.replace("-", "").length < 8) return showError("Le code compte 8 caractères (ex. K7P2-9XQM).")
        error.visibility = View.GONE
        val button = findViewById<Button>(R.id.pair_button)
        button.isEnabled = false
        button.text = "Connexion…"
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val body = JSONObject().put("code", code).put("appareil", "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(100))
                    Api.request(server, "/api/appels/appairage/valider", "POST", body = body, timeoutMs = 15000)
                }
            }
            button.isEnabled = true
            button.text = "Relier ce téléphone"
            result.onSuccess { json ->
                prefs.server = server
                prefs.token = json.getString("token")
                prefs.teamName = json.optString("equipe")
                prefs.revoked = false
                findViewById<TextInputEditText>(R.id.pair_code).setText("")
                refresh()
                sync(manual = false)
            }
            result.onFailure { failure ->
                showError(
                    when ((failure as? ApiException)?.status) {
                        400 -> "Code incorrect ou expiré : affichez un nouveau QR code dans Aumatly (valable 10 minutes)."
                        429 -> "Trop d’essais. Patientez quelques minutes."
                        null -> "Impossible de joindre $server. Vérifiez l’adresse et votre connexion."
                        else -> "Aumatly a répondu une erreur (${(failure as ApiException).status}). Réessayez."
                    }
                )
            }
        }
    }

    private fun showError(message: String) {
        findViewById<TextView>(R.id.pair_error).apply { text = message; visibility = View.VISIBLE }
    }

    private fun sync(manual: Boolean) {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { runCatching { Directory.sync(this@MainActivity) } }
            result.onFailure { failure ->
                if ((failure as? ApiException)?.status == 401) {
                    prefs.revoked = true
                    refresh()
                    return@launch
                }
                if (manual) Toast.makeText(this@MainActivity, "Synchronisation impossible pour le moment.", Toast.LENGTH_SHORT).show()
            }
            result.onSuccess { count -> if (manual) Toast.makeText(this@MainActivity, "$count couples à jour.", Toast.LENGTH_SHORT).show() }
            refresh()
        }
    }

    private fun demo() {
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "Activez d’abord « Affichage par-dessus l’appel ».", Toast.LENGTH_LONG).show()
            return
        }
        Overlay.show(this, "+33612345678", Caller(0, "Léa & Thomas", "Mariages.net · 14 juin 2027 · Lyon", "+33612345678"))
    }

    private fun confirmUnpair() {
        MaterialAlertDialogBuilder(this)
            .setTitle("Délier ce téléphone ?")
            .setMessage("Les noms des couples ne s’afficheront plus lors des appels. Vous pourrez le relier à nouveau avec un nouveau QR code.")
            .setNegativeButton("Annuler", null)
            .setPositiveButton("Délier") { _, _ ->
                prefs.clear()
                Directory.clear(this)
                Overlay.hide(this)
                refresh()
            }
            .show()
    }

    private fun screeningRoleHeld(): Boolean {
        val roles = getSystemService(RoleManager::class.java) ?: return false
        return roles.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING) && roles.isRoleHeld(RoleManager.ROLE_CALL_SCREENING)
    }

    private fun granted(permission: String) = checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    private fun refresh() {
        val paired = prefs.paired
        findViewById<View>(R.id.pair_section).visibility = if (paired) View.GONE else View.VISIBLE
        findViewById<View>(R.id.ready_section).visibility = if (paired) View.VISIBLE else View.GONE
        if (prefs.revoked) showError("L’accès de ce téléphone a été retiré depuis Aumatly. Reliez-le à nouveau avec un nouveau code.")
        if (!paired) return

        val rows = mutableListOf<Permission>(
            Permission("Identification des appels", "Permet à Aumatly de reconnaître le numéro qui appelle. Aucun appel n’est bloqué.", screeningRoleHeld()) {
                getSystemService(RoleManager::class.java)?.let { roleRequest.launch(it.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING)) }
            },
            Permission("Affichage par-dessus l’appel", "Pour montrer le nom du couple sur l’écran d’appel.", Settings.canDrawOverlays(this)) {
                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            },
            Permission("Suivi de l’appel", "Garde le nom affiché pendant l’appel et le retire quand vous raccrochez.", granted(Manifest.permission.READ_PHONE_STATE)) {
                permissionRequest.launch(Manifest.permission.READ_PHONE_STATE)
            },
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            rows += Permission("Notifications", "Retrouvez la fiche du couple après l’appel.", granted(Manifest.permission.POST_NOTIFICATIONS), optional = true) {
                permissionRequest.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        val list = findViewById<LinearLayout>(R.id.perm_list)
        list.removeAllViews()
        rows.forEach { permission ->
            val row = LayoutInflater.from(this).inflate(R.layout.row_permission, list, false)
            row.findViewById<TextView>(R.id.perm_title).text = permission.title
            row.findViewById<TextView>(R.id.perm_desc).text = permission.description
            row.findViewById<ImageView>(R.id.perm_ok).visibility = if (permission.ok) View.VISIBLE else View.GONE
            row.findViewById<Button>(R.id.perm_button).apply {
                visibility = if (permission.ok) View.GONE else View.VISIBLE
                setOnClickListener { permission.request() }
            }
            list.addView(row)
        }

        val missing = rows.count { !it.ok && !it.optional }
        findViewById<TextView>(R.id.ready_title).text = "Relié à ${prefs.teamName?.takeIf { it.isNotBlank() } ?: "Aumatly"}"
        findViewById<TextView>(R.id.ready_status).text =
            if (missing == 0) "Tout est prêt : les noms des couples s’afficheront lors de leurs appels."
            else "Encore $missing réglage${if (missing > 1) "s" else ""} à activer ci-dessous."

        val count = Directory.size(this)
        val last = prefs.lastSync
        val since = if (last > 0) DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS) else "jamais"
        findViewById<TextView>(R.id.directory_status).text = "$count couple${if (count > 1) "s" else ""} reconnu${if (count > 1) "s" else ""} · mis à jour $since"
    }
}
