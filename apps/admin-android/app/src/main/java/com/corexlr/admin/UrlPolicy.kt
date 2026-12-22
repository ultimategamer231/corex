package com.corexlr.admin

import java.net.URI
import java.net.URISyntaxException

/**
 * Where a link may open (docs/admin-android-plan.md, Section 6): pages of the admin stay
 * in the app; web, email, phone and WhatsApp links open in the phone's own apps; anything
 * else (javascript:, intent:, file:, content:, data:, blob:) is refused.
 */
class UrlPolicy(adminUrl: String) {
    enum class Decision { IN_APP, EXTERNAL, BLOCK }

    private val admin: URI = URI(adminUrl)

    /** The admin's origin, for example `https://admin.corexlr.com`. */
    val origin: String = "${admin.scheme}://${admin.authority}"

    fun decide(url: String): Decision {
        val uri = parse(url) ?: return Decision.BLOCK
        val scheme = uri.scheme?.lowercase() ?: return Decision.BLOCK
        if (isAdmin(uri)) return Decision.IN_APP
        return if (scheme in EXTERNAL_SCHEMES) Decision.EXTERNAL else Decision.BLOCK
    }

    fun isAdmin(url: String): Boolean = parse(url)?.let(::isAdmin) == true

    /**
     * The admin page for a path from a shortcut or a notification, or null when the path
     * is not a plain path inside the admin.
     */
    fun pageFor(path: String?): String? {
        if (path == null || !path.startsWith("/") || path.startsWith("//") || '\\' in path) return null
        val url = origin + path
        return if (decide(url) == Decision.IN_APP) url else null
    }

    /** Sign-in pages and the client invoice view, where no admin is signed in. */
    fun isSignedOutPage(url: String): Boolean {
        val path = parse(url)?.path ?: return true
        return SIGNED_OUT_PATHS.any { path == it || path.startsWith("$it/") }
    }

    private fun isAdmin(uri: URI): Boolean =
        uri.scheme.equals(admin.scheme, ignoreCase = true) &&
            uri.host != null &&
            uri.host.equals(admin.host, ignoreCase = true) &&
            uri.userInfo == null &&
            port(uri) == port(admin)

    private fun port(uri: URI): Int =
        if (uri.port != -1) uri.port else if (uri.scheme.equals("https", ignoreCase = true)) 443 else 80

    private fun parse(url: String): URI? =
        try {
            URI(url)
        } catch (_: URISyntaxException) {
            null
        }

    private companion object {
        val EXTERNAL_SCHEMES = setOf("https", "http", "mailto", "tel", "sms", "whatsapp")
        val SIGNED_OUT_PATHS = listOf("/login", "/invite", "/reset-password", "/forgot-password", "/i")
    }
}
