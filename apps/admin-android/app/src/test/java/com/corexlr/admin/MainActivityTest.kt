package com.corexlr.admin

import android.Manifest.permission.POST_NOTIFICATIONS
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.core.view.isVisible
import com.google.firebase.messaging.RemoteMessage
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog
import java.io.File
import java.time.Duration

/** The real screens, run on the JVM: the app lock around the admin and first-time setup. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w360dp-h760dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class MainActivityTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val keyguard = shadowOf(app.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager)
    private var controller: ActivityController<MainActivity>? = null

    private val activity get() = controller!!.get()
    private val content get() = activity.findViewById<View>(R.id.content)
    private val web get() = activity.findViewById<WebView>(R.id.web)
    private val dashboard = "${BuildConfig.ADMIN_URL}/"

    @Before
    fun setUp() {
        FakeAdmin.install()
        PushTokens.source = { "token-from-firebase-0123456789" }
        shadowOf(app).denyPermissions(POST_NOTIFICATIONS)
        FakeAdmin.calls.clear()
        FakeAdmin.answer = { path ->
            if (path == "/api/app/config") {
                FakeAdmin.Answer(200, """{"ok":true,"minVersion":"1.0.0"}""")
            } else {
                done(lockAfter = 1)
            }
        }
        keyguard.setIsDeviceSecure(true)
        // The lock belongs to the process, which the tests share: start each one locked.
        MainActivity.lock.onReturned(0, phoneIsSecure = false)
    }

    @After
    fun tearDown() {
        controller?.pause()?.stop()?.destroy()
    }

    private fun done(lockAfter: Int, supported: Boolean = true) = FakeAdmin.Answer(
        200,
        """{"ok":true,"device":{"id":"d","name":"Galaxy","lockAfterMinutes":$lockAfter},
           "admin":{"name":"Musu Kamara"},"minVersion":"1.0.0","supported":$supported}""",
    )

    private fun open(intent: Intent? = null) {
        controller = Robolectric.buildActivity(MainActivity::class.java, intent).setup()
        idle()
    }

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    private fun waitFor(what: String, condition: () -> Boolean) {
        val until = System.nanoTime() + 5_000_000_000
        while (!condition()) {
            assertTrue("Timed out: $what", System.nanoTime() < until)
            Thread.sleep(5)
            idle()
        }
    }

    private fun lockWindow(): android.app.Dialog? =
        ShadowDialog.getShownDialogs().lastOrNull { it.isShowing && it.findViewById<View>(R.id.lock_root) != null }

    private fun message(): AlertDialog? =
        ShadowDialog.getShownDialogs().filterIsInstance<AlertDialog>().lastOrNull { it.isShowing }

    private fun unlock() {
        activity.confirmedForTest()
        idle()
    }

    private fun leaveFor(seconds: Long) {
        controller!!.pause().stop()
        val before = SystemClock.elapsedRealtime()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(seconds))
        assertEquals("the test clock moved", seconds * 1000, SystemClock.elapsedRealtime() - before)
        controller!!.restart().resume()
        idle()
    }

    private fun pageFinished(url: String = dashboard) {
        shadowOf(web).webViewClient.onPageFinished(web, url)
        idle()
    }

    private fun picture(name: String, view: View) {
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        val folder = File("build/screens").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun assertLocked() {
        assertTrue(MainActivity.lock.isLocked)
        assertFalse("content must be hidden", content.isVisible)
        assertNotNull("the lock must cover the app", lockWindow())
    }

    private fun assertOpen() {
        assertFalse(MainActivity.lock.isLocked)
        assertTrue(content.isVisible)
        assertNull(lockWindow())
    }

    @Test
    fun opensLockedAndShowsTheAdminOnlyAfterUnlock() {
        open()
        assertLocked()
        val window = lockWindow()!!
        assertTrue(window.findViewById<View>(R.id.screen_lock).isVisible)
        assertFalse(window.findViewById<View>(R.id.screen_no_lock).isVisible)
        for (flags in listOf(window.window!!.attributes.flags, activity.window.attributes.flags)) {
            assertTrue("screenshots blocked", flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
        }
        picture("S02-lock", window.window!!.decorView)
        unlock()
        assertOpen()
    }

    @Test
    fun backNeverOpensTheLock() {
        open()
        @Suppress("DEPRECATION")
        lockWindow()!!.onBackPressed()
        idle()
        assertLocked()
    }

    @Test
    fun aShortAbsenceStaysOpenAndALongOneLocks() {
        open()
        unlock()
        leaveFor(seconds = 30)
        assertOpen()
        leaveFor(seconds = 61)
        assertLocked()
        unlock()
        assertOpen()
    }

    @Test
    fun theLockTimeSetInTheAdminIsUsed() {
        FakeAdmin.answer = { if (it.endsWith("config")) FakeAdmin.Answer(503, "{}") else done(lockAfter = 0) }
        open()
        pageFinished()
        waitFor("lock time saved") { AppPrefs(app).lockAfterMinutes == 0 }
        unlock()
        leaveFor(seconds = 1)
        assertLocked()
        assertEquals("Signed in as Musu Kamara", lockWindow()!!.findViewById<TextView>(R.id.lock_admin).text.toString())
        picture("S02-lock-name", lockWindow()!!.window!!.decorView)
    }

    @Test
    fun aPhoneWithoutScreenLockCannotOpenTheAdmin() {
        keyguard.setIsDeviceSecure(false)
        open()
        assertLocked()
        val window = lockWindow()!!
        assertTrue(window.findViewById<View>(R.id.screen_no_lock).isVisible)
        assertFalse(window.findViewById<View>(R.id.screen_lock).isVisible)
        picture("S13-no-screen-lock", window.window!!.decorView)
        unlock()
        assertLocked()

        window.findViewById<Button>(R.id.no_lock_settings).performClick()
        assertEquals(android.provider.Settings.ACTION_SECURITY_SETTINGS, shadowOf(activity).nextStartedActivity.action)

        keyguard.setIsDeviceSecure(true)
        leaveFor(seconds = 5)
        assertTrue(window.findViewById<View>(R.id.screen_lock).isVisible)
        unlock()
        assertOpen()
    }

    @Test
    fun removingThePhonesPinLocksTheAppAtOnce() {
        open()
        unlock()
        keyguard.setIsDeviceSecure(false)
        leaveFor(seconds = 1)
        assertLocked()
    }

    @Test
    fun messagesWaitBehindTheLock() {
        val before = AppPrefs(app).installId
        FakeAdmin.answer = { FakeAdmin.Answer(410, """{"ok":false,"code":"removed"}""") }
        open()
        pageFinished()
        waitFor("removed phone gets a new id") { AppPrefs(app).installId != before }
        assertNull("no message over the lock", message())
        unlock()
        assertNotNull(message())
    }

    @Test
    fun aNewPhoneIsSetUpOnce() {
        var named = false
        FakeAdmin.answer = { path ->
            when {
                path.endsWith("config") -> FakeAdmin.Answer(200, """{"ok":true,"minVersion":"1.0.0"}""")
                named -> done(lockAfter = 5)
                else -> FakeAdmin.Answer(400, """{"ok":false,"code":"name_required"}""")
            }
        }
        open()
        unlock()
        pageFinished("${dashboard}login")
        assertTrue("nothing is sent from sign-in", FakeAdmin.calls.none { "/device" in it })
        pageFinished()
        val setup = activity.findViewById<View>(R.id.screen_setup)
        waitFor("setup shown") { setup.isVisible }
        picture("S06-setup", activity.window.decorView)

        val name = activity.findViewById<EditText>(R.id.setup_name)
        name.setText("  ")
        activity.findViewById<Button>(R.id.setup_finish).performClick()
        assertTrue(activity.findViewById<View>(R.id.setup_error).isVisible)
        named = true
        name.setText("Work Galaxy")
        activity.findViewById<Button>(R.id.setup_finish).performClick()
        waitFor("setup finished") { !setup.isVisible }
        assertTrue(FakeAdmin.calls.last { "/device" in it }.contains(""""name":"Work Galaxy""""))
        assertEquals(5, AppPrefs(app).lockAfterMinutes)
    }

    @Test
    fun aPhoneSetUpBySomeoneElseIsSetUpAgainForThisPerson() {
        val before = AppPrefs(app).installId
        FakeAdmin.answer = { path ->
            val old = FakeAdmin.calls.lastOrNull()?.contains(before) == true
            when {
                path.endsWith("config") -> FakeAdmin.Answer(503, "{}")
                old -> FakeAdmin.Answer(403, """{"ok":false,"code":"not_allowed"}""")
                else -> FakeAdmin.Answer(400, """{"ok":false,"code":"name_required"}""")
            }
        }
        open()
        unlock()
        pageFinished()
        waitFor("setup shown") { activity.findViewById<View>(R.id.screen_setup).isVisible }
        assertTrue(AppPrefs(app).installId != before)
    }

    @Test
    fun anUnsupportedVersionAsksForTheUpdate() {
        FakeAdmin.answer = { FakeAdmin.Answer(200, """{"ok":true,"minVersion":"9.0.0"}""") }
        open()
        unlock()
        val update = activity.findViewById<View>(R.id.screen_update)
        waitFor("update shown") { update.isVisible }
        picture("S12-update", activity.window.decorView)
    }

    @Test
    fun aShortcutOpensItsPageBehindTheLock() {
        open(Intent().putExtra("path", "/leads/new"))
        assertLocked()
        assertEquals("${dashboard}leads/new", shadowOf(web).lastLoadedUrl)
        controller!!.newIntent(Intent().putExtra("path", "//evil.example/"))
        assertEquals("${dashboard}leads/new", shadowOf(web).lastLoadedUrl)
    }

    private fun devicePosts() = FakeAdmin.calls.filter { "/api/app/device" in it }

    private fun answerPermission(granted: Boolean) {
        val asked = shadowOf(activity).lastRequestedPermission
        assertEquals(listOf(POST_NOTIFICATIONS), asked.requestedPermissions.toList())
        if (granted) shadowOf(app).grantPermissions(POST_NOTIFICATIONS)
        val answer = if (granted) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED
        activity.onRequestPermissionsResult(asked.requestCode, arrayOf(POST_NOTIFICATIONS), intArrayOf(answer))
        idle()
    }

    @Test
    fun allowingNotificationsSendsThePhonesToken() {
        open()
        pageFinished()
        waitFor("registered") { AppPrefs(app).adminName != null }
        assertNull("no question over the lock", shadowOf(activity).lastRequestedPermission)
        unlock()
        answerPermission(granted = true)
        waitFor("token sent") { devicePosts().any { "token-from-firebase" in it } }
        assertTrue(devicePosts().last().contains(""""notifications":true"""))
    }

    @Test
    fun refusingNotificationsIsToldToTheAdminAndAskedOnlyOnce() {
        open()
        unlock()
        pageFinished()
        waitFor("asked") { shadowOf(activity).lastRequestedPermission != null }
        answerPermission(granted = false)
        waitFor("refusal sent") { devicePosts().any { """"notifications":false""" in it } }
        assertTrue(devicePosts().none { "token-from-firebase" in it })
        assertTrue(AppPrefs(app).askedForNotifications)
        controller!!.pause().stop().destroy()
        controller = null
        FakeAdmin.calls.clear()

        open()
        unlock()
        pageFinished()
        waitFor("told again") { devicePosts().any { """"notifications":false""" in it } }
        assertNull(shadowOf(activity).lastRequestedPermission)
    }

    private fun message(channel: String) = RemoteMessage(
        Bundle().apply {
            putString("gcm.n.e", "1")
            putString("gcm.n.title", "New website lead")
            putString("gcm.n.body", "Tap to open the lead.")
            putString("gcm.n.android_channel_id", channel)
            putString("gcm.n.tag", "lead-1")
            putString("path", "/leads/1")
        },
    )

    @Test
    fun aNotificationIsPrivateAndOpensItsPageBehindTheLock() {
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        PushService.received(app, message("new_leads"))
        assertEquals("nothing without permission", 0, manager.activeNotifications.size)

        shadowOf(app).grantPermissions(POST_NOTIFICATIONS)
        PushService.received(app, message("new_leads"))
        PushService.received(app, message("new_leads"))
        val shown = manager.activeNotifications.single().notification
        assertEquals("new_leads", shown.channelId)
        assertEquals(Notification.VISIBILITY_PRIVATE, shown.visibility)
        assertEquals("New website lead", shown.extras.getString(Notification.EXTRA_TITLE))
        PushService.received(app, message("unknown-channel"))
        assertEquals("general", manager.activeNotifications.single().notification.channelId)

        open(shadowOf(shown.contentIntent).savedIntent)
        assertLocked()
        assertEquals("${dashboard}leads/1", shadowOf(web).lastLoadedUrl)
    }

    @Test
    fun everyKindHasItsOwnChannel() {
        open()
        val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        assertEquals(
            setOf("new_leads", "payments", "systems", "daily_summary", "general"),
            manager.notificationChannels.map { it.id }.toSet(),
        )
    }
}
