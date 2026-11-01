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

/** Notification « Appel de Léa & Thomas » : la fiche reste à un geste après l'appel. */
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
        val intent = PendingIntent.getActivity(
            context,
            caller.leadId,
            DetailActivity.intent(context, number, caller),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.brand))
            .setContentTitle(caller.name)
            .setContentText(listOf(Phone.format(number), caller.label).filter { it.isNotBlank() }.joinToString(" · "))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setTimeoutAfter(15 * 60 * 1000L)
            .setContentIntent(intent)
            .addAction(0, context.getString(R.string.see_more), intent)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(1000 + caller.leadId, notification)
        } catch (error: SecurityException) {
            // Notifications refusées : le bandeau suffit.
        }
    }
}
