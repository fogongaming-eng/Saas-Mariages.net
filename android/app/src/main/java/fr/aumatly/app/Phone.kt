package fr.aumatly.app

/**
 * Numéros au format international E.164 (+33612345678), identique au serveur (lib/phone.ts) :
 * « 06 12 34 56 78 », « +33 6… », « 0033 6… » désignent le même couple.
 */
object Phone {
    private val VALID = Regex("^[1-9]\\d{6,14}$")

    fun toE164(raw: String?, defaultCountry: String = "33"): String? {
        if (raw.isNullOrBlank()) return null
        var digits = raw.trim().filter { it.isDigit() || it == '+' }
        digits = when {
            digits.startsWith("+") -> digits.substring(1).replace("+", "")
            digits.startsWith("00") -> digits.substring(2)
            digits.startsWith("0") && digits.length == 10 -> defaultCountry + digits.substring(1)
            digits.length == 9 && digits[0] in '1'..'9' -> defaultCountry + digits
            else -> digits
        }
        if (digits.startsWith("330") && digits.length == 12) digits = "33" + digits.substring(3)
        if (!VALID.matches(digits)) return null
        if (digits.startsWith("33") && digits.length != 11) return null
        return "+$digits"
    }

    /** +33 6 12 34 56 78 pour la France, sinon le numéro tel quel. */
    fun format(number: String?): String {
        if (number.isNullOrBlank()) return ""
        val e164 = toE164(number) ?: return number
        val fr = Regex("^\\+33(\\d)(\\d{2})(\\d{2})(\\d{2})(\\d{2})$").find(e164) ?: return e164
        return "+33 " + fr.groupValues.drop(1).joinToString(" ")
    }
}
