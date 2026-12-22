package com.corexlr.admin

/**
 * When the app is locked (docs/admin-android-plan.md, 3.1; decisions A3 and A10). It is
 * locked from the start of the process, and again on returning after the "Lock after"
 * time. Only [unlock], called after Android confirmed the person, opens it.
 *
 * [clock] is the time since the phone started, sleep included, in milliseconds: changing
 * the phone's date does not affect it.
 */
class AppLock(private val clock: () -> Long) {
    var isLocked: Boolean = true
        private set

    private var leftAt: Long? = null

    /** The app went to the background, or the screen turned off. */
    fun onLeft() {
        if (!isLocked) leftAt = clock()
    }

    /** The app is in front again. A phone without a screen lock is always locked out. */
    fun onReturned(lockAfterMinutes: Int, phoneIsSecure: Boolean) {
        val left = leftAt
        leftAt = null
        val away = if (left == null) null else clock() - left
        // A clock that went backwards is not trusted.
        val tooLong = away != null && (away < 0 || away >= lockAfterMinutes * 60_000L)
        if (tooLong || !phoneIsSecure) isLocked = true
    }

    fun unlock() {
        isLocked = false
        leftAt = null
    }
}
