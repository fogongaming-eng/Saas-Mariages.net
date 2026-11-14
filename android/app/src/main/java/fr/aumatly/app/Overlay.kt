package fr.aumatly.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.TextView

/**
 * Bandeau par-dessus l'écran d'appel, comme les noms affichés par WhatsApp pour un numéro inconnu :
 * le numéro, en gris le nom du couple, et « Voir plus » qui ouvre toute la conversation.
 * Reste visible pendant l'appel ; disparaît au raccroché (ou après 3 minutes sans nouvelles).
 */
object Overlay {
    private var view: View? = null
    private val handler = Handler(Looper.getMainLooper())
    private val autoHide = Runnable { view?.context?.let { hide(it) } }

    @SuppressLint("InflateParams")
    @Suppress("DEPRECATION")
    fun show(context: Context, number: String, caller: Caller) {
        if (!Settings.canDrawOverlays(context)) return
        val app = context.applicationContext
        val windowManager = app.getSystemService(WindowManager::class.java) ?: return
        val existing = view
        val card = existing ?: LayoutInflater.from(ContextThemeWrapper(app, R.style.Theme_Aumatly)).inflate(R.layout.overlay_caller, null)

        card.findViewById<TextView>(R.id.overlay_number).text = Phone.format(number)
        card.findViewById<TextView>(R.id.overlay_name).text = caller.name
        val label = card.findViewById<TextView>(R.id.overlay_label)
        label.text = caller.label
        label.visibility = if (caller.label.isBlank()) View.GONE else View.VISIBLE
        val openDetail = View.OnClickListener {
            app.startActivity(CallTransferWindowActivity.intent(app, number, caller.name, caller.label, caller.leadId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            hide(app)
        }
        card.findViewById<View>(R.id.overlay_more).setOnClickListener(openDetail)
        card.setOnClickListener(openDetail)
        card.findViewById<ImageButton>(R.id.overlay_close).setOnClickListener { hide(app) }

        if (existing == null) {
            val metrics = app.resources.displayMetrics
            val margin = (16 * metrics.density).toInt()
            val params = WindowManager.LayoutParams(
                metrics.widthPixels - 2 * margin,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED,
                PixelFormat.TRANSLUCENT,
            )
            // Au premier tiers de l'écran : ni sur le nom affiché par le téléphone, ni sur les boutons répondre/refuser.
            params.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            params.y = (metrics.heightPixels * 0.28).toInt()
            params.title = "Aumatly"
            try {
                windowManager.addView(card, params)
                view = card
            } catch (error: Exception) {
                return
            }
        }
        handler.removeCallbacks(autoHide)
        handler.postDelayed(autoHide, 3 * 60 * 1000L)
    }

    fun hide(context: Context) {
        handler.removeCallbacks(autoHide)
        val current = view ?: return
        view = null
        val windowManager = context.applicationContext.getSystemService(WindowManager::class.java)
        runCatching { windowManager?.removeView(current) }
    }

    val visible: Boolean get() = view != null
}
