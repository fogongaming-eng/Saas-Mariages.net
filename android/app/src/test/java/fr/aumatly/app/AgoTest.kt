package fr.aumatly.app

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.ZoneId

class AgoTest {
    private val now = 1_800_000_000_000L
    private val paris = ZoneId.of("Europe/Paris")

    @Test
    fun dureesEnFrancais() {
        assertEquals("à l’instant", Ago.format(now - 20_000, now, paris))
        assertEquals("il y a 5 min", Ago.format(now - 5 * 60_000, now, paris))
        assertEquals("il y a 3 h", Ago.format(now - 3 * 3_600_000, now, paris))
        assertEquals("il y a 1 jour", Ago.format(now - 30 * 3_600_000, now, paris))
        assertEquals("il y a 2 jours", Ago.format(now - 50 * 3_600_000, now, paris))
    }

    @Test
    fun auDelaDUneSemaineLaDate() {
        // 1 800 000 000 000 ms = 15 janvier 2027 ; dix jours plus tôt : 5 janvier.
        assertEquals("le 5 janv.", Ago.format(now - 10 * 86_400_000L, now, paris))
    }

    @Test
    fun horlogeEnAvanceSansValeurNegative() {
        assertEquals("à l’instant", Ago.format(now + 60_000, now, paris))
    }
}
