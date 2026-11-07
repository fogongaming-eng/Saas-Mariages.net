package fr.aumatly.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * « Voir plus » : tout ce qui s'est passé avec le couple (informations, notes, conversation complète),
 * lisible pendant que le téléphone sonne ou pendant l'appel, même téléphone verrouillé.
 */
class DetailActivity : AppCompatActivity() {

    companion object {
        private const val EXTRA_NUMBER = "numero"
        private const val EXTRA_LEAD = "demande"
        private const val EXTRA_NAME = "nom"
        private const val EXTRA_LABEL = "ligne"

        fun intent(context: Context, number: String, caller: Caller): Intent =
            Intent(context, DetailActivity::class.java)
                .putExtra(EXTRA_NUMBER, number)
                .putExtra(EXTRA_LEAD, caller.leadId)
                .putExtra(EXTRA_NAME, caller.name)
                .putExtra(EXTRA_LABEL, caller.label)

        private val FR = Locale.FRENCH
        private val PARIS = ZoneId.of("Europe/Paris")
        private val DAY = DateTimeFormatter.ofPattern("d MMMM yyyy", FR)
        private val MOMENT = DateTimeFormatter.ofPattern("d MMM yyyy 'à' HH:mm", FR)

        private val STATUS = mapOf(
            "nouveau" to "Nouveau", "repondu" to "Répondu", "rdv" to "Rendez-vous",
            "devis" to "Devis envoyé", "gagne" to "Signé", "perdu" to "Perdu",
        )

        fun day(iso: String?): String? = runCatching { LocalDate.parse(iso).format(DAY) }.getOrNull()
        fun moment(iso: String?): String? = runCatching { OffsetDateTime.parse(iso).atZoneSameInstant(PARIS).format(MOMENT) }.getOrNull()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_detail)
        findViewById<ImageButton>(R.id.detail_close).setOnClickListener { finish() }
        render(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        render(intent)
    }

    private fun render(intent: Intent) {
        val number = intent.getStringExtra(EXTRA_NUMBER) ?: ""
        val leadId = intent.getIntExtra(EXTRA_LEAD, 0)
        findViewById<TextView>(R.id.detail_number).text = Phone.format(number)
        findViewById<TextView>(R.id.detail_name).text = intent.getStringExtra(EXTRA_NAME) ?: ""
        findViewById<TextView>(R.id.detail_label).text = intent.getStringExtra(EXTRA_LABEL) ?: ""
        findViewById<LinearLayout>(R.id.detail_messages).removeAllViews()
        val info = findViewById<TextView>(R.id.detail_info)
        val progress = findViewById<ProgressBar>(R.id.detail_progress)
        val prefs = Prefs(this)
        val server = prefs.server
        val token = prefs.token
        if (leadId <= 0 || server == null || token == null) {
            progress.visibility = View.GONE
            info.text = "Démonstration : la fiche complète s’affiche ici quand un client appelle."
            return
        }
        info.text = ""
        progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching { Api.request(server, "/api/appels/fiche/$leadId", token = token, timeoutMs = 8000) }
            }
            progress.visibility = View.GONE
            result.onSuccess { card -> show(card) }
            result.onFailure { error ->
                info.text = if (error is ApiException && error.status == 404) "Cette demande n’existe plus dans Aumatly."
                else "Pas de connexion : seules les informations de base sont affichées. Réessayez dans un instant."
            }
        }
    }

    private fun show(card: JSONObject) {
        findViewById<TextView>(R.id.detail_name).text = card.optString("name")
        findViewById<TextView>(R.id.detail_label).text = card.optString("label")
        STATUS[card.optString("status")]?.let { label ->
            findViewById<TextView>(R.id.detail_status).apply { text = label; visibility = View.VISIBLE }
        }
        if (card.optBoolean("dateConflict")) {
            findViewById<TextView>(R.id.detail_warning).apply {
                text = "Attention : cette date est déjà réservée dans votre agenda."
                visibility = View.VISIBLE
            }
        }

        val facts = findViewById<LinearLayout>(R.id.detail_facts)
        facts.removeAllViews()
        val rows = listOfNotNull(
            day(card.optStringOrNull("weddingDate"))?.let { "Date du mariage" to it },
            card.optStringOrNull("location")?.let { "Lieu" to it },
            card.optIntOrNull("guests")?.let { "Invités" to it.toString() },
            card.optIntOrNull("budget")?.let { "Budget" to "%,d €".format(FR, it).replace(',', ' ') },
            card.optStringOrNull("phone")?.let { "Téléphone" to it },
            card.optStringOrNull("email")?.let { "E-mail" to it },
            moment(card.optStringOrNull("receivedAt"))?.let { "Demande reçue le" to it },
        )
        rows.forEach { (label, value) -> facts.addView(fact(label, value)) }
        facts.visibility = if (rows.isEmpty()) View.GONE else View.VISIBLE

        card.optStringOrNull("notes")?.let { notes ->
            // Libellé discret au-dessus des notes, comme les autres informations de la fiche.
            val label = "Vos notes"
            val text = SpannableStringBuilder("$label\n$notes").apply {
                setSpan(ForegroundColorSpan(getColor(R.color.muted)), 0, label.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(RelativeSizeSpan(0.9f), 0, label.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            findViewById<TextView>(R.id.detail_notes).apply { this.text = text; visibility = View.VISIBLE }
        }

        val list = findViewById<LinearLayout>(R.id.detail_messages)
        list.removeAllViews()
        val messages = card.optJSONArray("messages")
        val count = messages?.length() ?: 0
        findViewById<TextView>(R.id.detail_conversation_title).visibility = if (count > 0) View.VISIBLE else View.GONE
        for (i in 0 until count) {
            val message = messages!!.optJSONObject(i) ?: continue
            list.addView(bubble(message))
        }
        val calls = card.optJSONArray("calls")?.length() ?: 0
        findViewById<TextView>(R.id.detail_info).text = when {
            count == 0 -> "Aucun message échangé pour l’instant."
            calls > 1 -> "Ce client vous a déjà appelé ${calls - 1} fois."
            else -> ""
        }

        val url = card.optStringOrNull("url")
        findViewById<Button>(R.id.detail_open).apply {
            visibility = if (url != null) View.VISIBLE else View.GONE
            setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }
    }

    private fun fact(label: String, value: String): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(4), 0, dp(4))
        }
        row.addView(TextView(this).apply {
            text = label
            setTextColor(getColor(R.color.muted))
            textSize = 14f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        row.addView(TextView(this).apply {
            text = value
            setTextColor(getColor(R.color.text))
            textSize = 14f
            gravity = Gravity.END
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.4f)
        })
        return row
    }

    private fun bubble(message: JSONObject): View {
        val mine = message.optString("from") == "vous"
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(if (mine) R.drawable.bg_bubble_vous else R.drawable.bg_bubble_couple)
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        box.addView(TextView(this).apply {
            text = listOfNotNull(if (mine) "Vous" else "Le client", moment(message.optStringOrNull("at"))).joinToString(" · ")
            setTextColor(getColor(R.color.muted))
            textSize = 12f
        })
        message.optStringOrNull("subject")?.let { subject ->
            box.addView(TextView(this).apply {
                text = subject
                setTextColor(getColor(R.color.text))
                textSize = 14f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setPadding(0, dp(4), 0, 0)
            })
        }
        box.addView(TextView(this).apply {
            text = message.optString("body").trim()
            setTextColor(getColor(R.color.text))
            textSize = 14f
            setPadding(0, dp(4), 0, 0)
            setTextIsSelectable(true)
        })
        val params = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        params.topMargin = dp(8)
        if (mine) params.marginStart = dp(32) else params.marginEnd = dp(32)
        box.layoutParams = params
        return box
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}

fun JSONObject.optStringOrNull(name: String): String? =
    if (isNull(name)) null else optString(name).takeIf { it.isNotBlank() }

fun JSONObject.optIntOrNull(name: String): Int? =
    if (isNull(name) || !has(name)) null else optInt(name)
