package com.corexlr.admin

/** App versions as three numbers, for example 1.2.0 (the admin checks the same way). */
object Versions {
    private val VERSION = Regex("""^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$""")

    fun isVersion(text: String?): Boolean = text != null && VERSION.matches(text)

    /** Negative, zero or positive as [a] is older than, the same as or newer than [b]. */
    fun compare(a: String, b: String): Int {
        val pa = VERSION.matchEntire(a)?.groupValues ?: throw IllegalArgumentException(a)
        val pb = VERSION.matchEntire(b)?.groupValues ?: throw IllegalArgumentException(b)
        for (i in 1..3) {
            val diff = pa[i].toInt() - pb[i].toInt()
            if (diff != 0) return diff
        }
        return 0
    }

    /** True unless [minimum] is a valid version newer than [current]. */
    fun isSupported(current: String, minimum: String?): Boolean =
        minimum == null || !isVersion(minimum) || compare(current, minimum) >= 0
}
