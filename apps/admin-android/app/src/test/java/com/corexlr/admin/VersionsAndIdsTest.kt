package com.corexlr.admin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class VersionsAndIdsTest {
    @Test
    fun comparesVersionsPartByPart() {
        assertTrue(Versions.compare("1.10.0", "1.9.9") > 0)
        assertEquals(0, Versions.compare("1.0.0", "1.0.0"))
        assertTrue(Versions.compare("0.9.12", "1.0.0") < 0)
    }

    @Test
    fun asksForAnUpdateOnlyWhenTheMinimumIsNewer() {
        assertTrue(Versions.isSupported("1.0.0", "1.0.0"))
        assertTrue(Versions.isSupported("1.2.0", "1.0.0"))
        assertFalse(Versions.isSupported("1.0.0", "1.2.0"))
        // Unknown or unreadable minimum: never lock anyone out.
        assertTrue(Versions.isSupported("1.0.0", null))
        assertTrue(Versions.isSupported("1.0.0", "latest"))
    }

    @Test
    fun installIdsAreRandomAndInTheFormTheAdminExpects() {
        val first = InstallId.generate()
        val second = InstallId.generate()
        assertTrue(first, InstallId.isValid(first))
        assertEquals(43, first.length)
        assertNotEquals(first, second)
        assertFalse(InstallId.isValid("short"))
        assertFalse(InstallId.isValid(null))
    }
}
