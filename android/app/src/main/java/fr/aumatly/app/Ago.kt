package fr.aumatly.app

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** « il y a 5 min » en français, quelle que soit la langue du téléphone (l'application est en français). */
object Ago {
    private val DAY: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM", Locale.FRENCH)

    fun format(then: Long, now: Long = System.currentTimeMillis(), zone: ZoneId = ZoneId.systemDefault()): String {
        val seconds = ((now - then) / 1000).coerceAtLeast(0)
        return when {
            seconds < 60 -> "à l’instant"
            seconds < 3_600 -> "il y a ${seconds / 60} min"
            seconds < 86_400 -> "il y a ${seconds / 3_600} h"
            seconds < 7 * 86_400 -> (seconds / 86_400).let { days -> "il y a $days jour${if (days > 1) "s" else ""}" }
            else -> "le " + DAY.format(Instant.ofEpochMilli(then).atZone(zone))
        }
    }
}
