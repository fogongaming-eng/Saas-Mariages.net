package fr.aumatly.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PhoneTest {
    @Test
    fun numerosFrancaisEcritsDeToutesLesFacons() {
        listOf("06 12 34 56 78", "06.12.34.56.78", "0612345678", "+33 6 12 34 56 78", "+33612345678", "0033 6 12 34 56 78", "+33 (0)6 12 34 56 78", "6 12 34 56 78")
            .forEach { assertEquals(it, "+33612345678", Phone.toE164(it)) }
    }

    @Test
    fun numerosEtrangersEtInexploitables() {
        assertEquals("+32470123456", Phone.toE164("+32 470 12 34 56"))
        assertEquals("+41791234567", Phone.toE164("+41 79 123 45 67"))
        listOf(null, "", "pas de numéro", "12", "+33 6 12 34", "+0612345678").forEach { assertNull(it, Phone.toE164(it)) }
    }

    @Test
    fun affichage() {
        assertEquals("+33 6 12 34 56 78", Phone.format("0612345678"))
        assertEquals("+32470123456", Phone.format("+32470123456"))
    }
}
