package fr.aumatly.app

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DirectoryTest {
    private val json = JSONObject(
        """{"count":2,"entries":[
          {"number":"+33612345678","display":"+33 6 12 34 56 78","name":"Léa & Thomas","label":"Mariages.net · 14 juin 2027 · Lyon","leadId":12},
          {"number":"pas un numéro","name":"X","label":"","leadId":3}
        ]}"""
    )

    @Test
    fun lectureDeLAnnuaire() {
        val directory = Directory.parse(json)
        assertEquals(1, directory.size)
        val caller = directory["+33612345678"]!!
        assertEquals("Léa & Thomas", caller.name)
        assertEquals("Mariages.net · 14 juin 2027 · Lyon", caller.label)
        assertEquals(12, caller.leadId)
    }

    @Test
    fun coupleRenvoyeParLApi() {
        val caller = Directory.callerFrom(JSONObject("""{"leadId":12,"name":"Léa & Thomas","label":"Mariages.net"}"""), "+33612345678")
        assertEquals(12, caller!!.leadId)
        assertNull(Directory.callerFrom(JSONObject("""{"leadId":0}"""), "+33612345678"))
        assertNull(Directory.callerFrom(null, "+33612345678"))
    }
}
