package com.corexlr.admin

import android.content.Context
import androidx.core.content.edit

/** The app's own settings, in its private storage (never backed up). */
class AppPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("corex_admin", Context.MODE_PRIVATE)

    /** This install's secret, made on first use (see [InstallId]). */
    val installId: String
        get() {
            val stored = prefs.getString(KEY_INSTALL, null)
            if (InstallId.isValid(stored)) return stored!!
            return InstallId.generate().also { prefs.edit { putString(KEY_INSTALL, it) } }
        }

    /** After the phone was removed: the next setup is a new phone. */
    fun resetInstallId() = prefs.edit { remove(KEY_INSTALL) }

    /** How long the app may stay in the background before it locks (see [AppLock]). */
    var lockAfterMinutes: Int
        get() = prefs.getInt(KEY_LOCK, 1)
        set(value) = prefs.edit { putInt(KEY_LOCK, value) }

    /** Whose sign-in this phone holds, for the lock screen; null when unknown. */
    var adminName: String?
        get() = prefs.getString(KEY_ADMIN, null)
        set(value) = prefs.edit { putString(KEY_ADMIN, value) }

    /** Whether Android's notification question was shown; it is asked once. */
    var askedForNotifications: Boolean
        get() = prefs.getBoolean(KEY_ASKED, false)
        set(value) = prefs.edit { putBoolean(KEY_ASKED, value) }

    private companion object {
        const val KEY_INSTALL = "install_id"
        const val KEY_ASKED = "asked_for_notifications"
        const val KEY_ADMIN = "admin_name"
        const val KEY_LOCK = "lock_after_minutes"
    }
}
