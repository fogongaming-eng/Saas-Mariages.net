package fr.aumatly.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** Notification unique d'appel : numéro, nom du couple, ligne Mariages.net, « Voir plus » et « Envoyer à… ». */
object Notifications {
    private const val CHANNEL_CALLS = "appels"

    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(CHANNEL_CALLS, context.getString(R.string.channel_calls), NotificationManager.IMPORTANCE_HIGH)
        channel.description = context.getString(R.string.channel_calls_description)
        manager.createNotificationChannel(channel)
    }

    fun incoming(context: Context, number: String, caller: Caller) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        // « Voir plus » : ouvre la fenêtre flottante (pas plein écran directement)
        val detailIntent = PendingIntent.getActivity(
            context,
            caller.leadId,
            CallTransferWindowActivity.intent(context, number, caller.name, caller.label, caller.leadId),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        // « Envoyer à… » : ouvre le sélecteur d'appareil destinataire du transfert
        val sendIntent = PendingIntent.getActivity(
            context,
            2000 + caller.leadId,
            SendToDeviceActivity.intent(context, number, caller.leadId),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.brand))
            .setContentTitle(caller.name)
            .setContentText(listOf(Phone.format(number), caller.label).filter { it.isNotBlank() }.joinToString(" · "))
            .setSubText(number)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setTimeoutAfter(15 * 60 * 1000L)
            .setContentIntent(detailIntent)
            .addAction(0, context.getString(R.string.see_more), detailIntent)
            .addAction(0, context.getString(R.string.notification_send_action), sendIntent)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(1000 + caller.leadId, notification)
        } catch (error: SecurityException) {
            // Notifications refusées : le bandeau système suffit.
        }
    }
}
