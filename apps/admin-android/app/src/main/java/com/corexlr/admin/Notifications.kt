package com.corexlr.admin

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Phone notifications (docs/admin-android-plan.md, Section 4). Android shows them itself
 * while the app is in the background; [show] does the same while it is open. A channel per
 * kind lets people mute one kind in the phone's settings.
 */
object Notifications {
    /** Channel ids the admin sends to (apps/admin/lib/push-messages.ts). */
    private val CHANNELS = listOf(
        Triple("new_leads", R.string.channel_new_leads, NotificationManagerCompat.IMPORTANCE_HIGH),
        Triple("payments", R.string.channel_payments, NotificationManagerCompat.IMPORTANCE_DEFAULT),
        Triple("systems", R.string.channel_systems, NotificationManagerCompat.IMPORTANCE_HIGH),
        Triple("daily_summary", R.string.channel_daily_summary, NotificationManagerCompat.IMPORTANCE_DEFAULT),
        Triple(GENERAL, R.string.channel_general, NotificationManagerCompat.IMPORTANCE_DEFAULT),
    )

    fun createChannels(context: Context) {
        NotificationManagerCompat.from(context).createNotificationChannelsCompat(
            CHANNELS.map { (id, name, importance) ->
                NotificationChannelCompat.Builder(id, importance).setName(context.getString(name)).build()
            },
        )
    }

    /** Whether Android lets the app show notifications. */
    fun allowed(context: Context): Boolean {
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        return permitted && NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    @SuppressLint("MissingPermission") // Checked by allowed().
    fun show(context: Context, title: String, body: String, channel: String?, tag: String?, path: String?) {
        if (!allowed(context)) return
        createChannels(context)
        val open = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_MAIN)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(MainActivity.EXTRA_PATH, path)
        val id = tag ?: path ?: GENERAL
        val notification = NotificationCompat.Builder(context, channel?.takeIf(::isChannel) ?: GENERAL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.primary))
            .setContentTitle(title)
            .setContentText(body)
            // A locked phone set to hide sensitive content shows only "Corex Admin" (S09).
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(
                    context,
                    id.hashCode(),
                    open,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .build()
        NotificationManagerCompat.from(context).notify(id, 0, notification)
    }

    private fun isChannel(id: String) = CHANNELS.any { it.first == id }

    private const val GENERAL = "general"
}
