package fr.aumatly.app

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Annuaire des couples tenu à jour en arrière-plan (toutes les 30 minutes, avec réseau). */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val prefs = Prefs(applicationContext)
        if (!prefs.paired) return Result.success()
        return try {
            Directory.sync(applicationContext)
            Result.success()
        } catch (error: ApiException) {
            if (error.status == 401) {
                prefs.revoked = true
                Result.success()
            } else Result.retry()
        } catch (error: Exception) {
            Result.retry()
        }
    }

    companion object {
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<SyncWorker>(30, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork("annuaire", ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}
