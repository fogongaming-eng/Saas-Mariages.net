package fr.aumatly.app

import android.app.Application
import android.content.Context

class AumatlyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifications.createChannels(this)
        SyncWorker.schedule(this)
        // Surveiller les appels entrants dès le démarrage (y compris numéros dans les contacts)
        CallStateWatcher.watch(this)
    }
}
