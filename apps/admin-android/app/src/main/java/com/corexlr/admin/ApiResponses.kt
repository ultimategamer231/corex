package com.corexlr.admin

import org.json.JSONObject

/** The admin's answer to `POST /api/app/device` (apps/admin/app/api/app/device/route.ts). */
sealed interface Registration {
    data class Done(
        val lockAfterMinutes: Int,
        val supported: Boolean,
        val minVersion: String,
        val adminName: String?,
    ) : Registration

    /** A new phone: ask for its name (mock-up S06). */
    data object NeedsName : Registration

    /** Signed in with a trusted device rather than the authenticator code. */
    data object NeedsCode : Registration

    /** Someone removed this phone; it must be set up again. */
    data object Removed : Registration

    /** Set up by someone else on the team, who used this phone before. */
    data object OtherPerson : Registration

    data object TooMany : Registration

    data object SignedOut : Registration

    data object Failed : Registration
}

object ApiResponses {
    private val LOCK_CHOICES = setOf(0, 1, 5, 15)

    fun registration(status: Int, json: JSONObject?): Registration {
        if (status == 200 && json?.optBoolean("ok") == true) {
            val device = json.optJSONObject("device") ?: return Registration.Failed
            val lock = device.optInt("lockAfterMinutes", 1).takeIf { it in LOCK_CHOICES } ?: 1
            val min = json.optString("minVersion").takeIf(Versions::isVersion) ?: "1.0.0"
            val admin = json.optJSONObject("admin")?.optString("name")?.trim()?.take(100)?.ifEmpty { null }
            return Registration.Done(lock, json.optBoolean("supported", true), min, admin)
        }
        if (status == 401) return Registration.SignedOut
        return when (json?.optString("code")) {
            "name_required" -> Registration.NeedsName
            "needs_code" -> Registration.NeedsCode
            "removed" -> Registration.Removed
            "not_allowed" -> Registration.OtherPerson
            "too_many" -> Registration.TooMany
            else -> Registration.Failed
        }
    }

    /** The lowest supported version from `GET /api/app/config`, or null if unknown. */
    fun minVersion(status: Int, json: JSONObject?): String? =
        if (status == 200 && json?.optBoolean("ok") == true) {
            json.optString("minVersion").takeIf(Versions::isVersion)
        } else {
            null
        }
}
