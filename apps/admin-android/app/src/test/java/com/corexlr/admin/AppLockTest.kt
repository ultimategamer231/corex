package com.corexlr.admin

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppLockTest {
    private var now = 1_000_000L
    private val lock = AppLock { now }

    private fun away(milliseconds: Long, lockAfterMinutes: Int, secure: Boolean = true): Boolean {
        lock.unlock()
        lock.onLeft()
        now += milliseconds
        lock.onReturned(lockAfterMinutes, secure)
        return lock.isLocked
    }

    @Test
    fun startsLockedAndOnlyUnlockOpensIt() {
        assertTrue(lock.isLocked)
        lock.onReturned(15, phoneIsSecure = true)
        assertTrue(lock.isLocked)
        lock.unlock()
        assertFalse(lock.isLocked)
    }

    @Test
    fun locksOnceTheChosenTimeHasPassed() {
        for (minutes in listOf(1, 5, 15)) {
            val limit = minutes * 60_000L
            assertFalse("$minutes just before", away(limit - 1, minutes))
            assertTrue("$minutes at the limit", away(limit, minutes))
            assertTrue("$minutes long after", away(limit * 100, minutes))
        }
    }

    @Test
    fun immediatelyLocksOnEveryReturn() {
        assertTrue(away(0, 0))
        assertTrue(away(1, 0))
    }

    @Test
    fun leavingAgainWhileLockedDoesNotRestartTheTime() {
        assertTrue(away(60_000, 1))
        lock.onLeft()
        now += 10
        lock.onReturned(1, phoneIsSecure = true)
        assertTrue(lock.isLocked)
    }

    @Test
    fun aPhoneWithoutScreenLockIsLockedOut() {
        assertTrue(away(0, 15, secure = false))
    }

    @Test
    fun aClockThatWentBackwardsLocks() {
        assertTrue(away(-5_000, 15))
    }

    @Test
    fun returningWithoutHavingLeftStaysOpen() {
        lock.unlock()
        now += 3_600_000
        lock.onReturned(1, phoneIsSecure = true)
        assertFalse(lock.isLocked)
    }
}
