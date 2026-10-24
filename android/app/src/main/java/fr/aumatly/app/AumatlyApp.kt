package fr.aumatly.app

import android.app.Application

class AumatlyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Notifications.createChannels(this)
        SyncWorker.schedule(this)
    }
}
