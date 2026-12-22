package com.corexlr.admin

import android.content.Context
import android.webkit.WebSettings
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.TimeUnit

/** This phone's Firebase token, which the admin sends notifications to. */
object PushTokens {
    /** Where the token comes from; replaced in tests. */
    internal var source: () -> String? = ::fromFirebase

    /**
     * Tells the admin where to send this phone's notifications, or that Android does not
     * allow any. Without a token (no connection, no Google Play services, or a build without
     * the Firebase file) the admin keeps what it has. Run off the main thread.
     */
    fun sync(api: AdminApi, installId: String, allowed: Boolean) {
        if (!allowed) {
            api.register(installId, BuildConfig.VERSION_NAME, notifications = false)
            return
        }
        val token = source() ?: return
        api.register(installId, BuildConfig.VERSION_NAME, pushToken = token, notifications = true)
    }

    private fun fromFirebase(): String? = runCatching {
        // Throws in a build without google-services.json.
        FirebaseApp.getInstance()
        Tasks.await(FirebaseMessaging.getInstance().token, 20, TimeUnit.SECONDS)
    }.getOrNull()
}

/** Receives notifications while the app is open, and new tokens at any time. */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) = received(this, message)

    override fun onNewToken(token: String) {
        val prefs = AppPrefs(this)
        // Before setup there is no phone to give a token to; setup sends it.
        if (prefs.adminName == null || !Notifications.allowed(this)) return
        val api = AdminApi(UrlPolicy(BuildConfig.ADMIN_URL).origin, userAgent(this), WebCookies())
        api.register(prefs.installId, BuildConfig.VERSION_NAME, pushToken = token, notifications = true)
    }

    internal companion object {
        fun received(context: Context, message: RemoteMessage) {
            val content = message.notification ?: return
            Notifications.show(
                context,
                title = content.title ?: return,
                body = content.body.orEmpty(),
                channel = content.channelId,
                tag = content.tag,
                path = message.data["path"],
            )
        }

        private fun userAgent(context: Context): String =
            "${WebSettings.getDefaultUserAgent(context)} CorexAdminAndroid/${BuildConfig.VERSION_NAME}"
    }
}
