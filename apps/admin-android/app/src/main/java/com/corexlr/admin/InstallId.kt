package com.corexlr.admin

import java.security.SecureRandom
import java.util.Base64

/**
 * The secret that identifies this install to the admin: 32 random bytes, base64url, 43
 * characters. Kept only in the app's private storage; the admin stores a hash.
 */
object InstallId {
    private val random = SecureRandom()

    fun generate(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    fun isValid(text: String?): Boolean = text != null && Regex("^[A-Za-z0-9_-]{43}$").matches(text)
}
