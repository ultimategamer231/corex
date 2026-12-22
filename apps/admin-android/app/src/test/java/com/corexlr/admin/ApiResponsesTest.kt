package com.corexlr.admin

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ApiResponsesTest {
    private fun json(text: String) = JSONObject(text)

    @Test
    fun readsASuccessfulRegistration() {
        val done = ApiResponses.registration(
            200,
            json("""{"ok":true,"device":{"id":"d","name":"Galaxy","lockAfterMinutes":5},"admin":{"name":"Musu Kamara"},"minVersion":"1.2.0","supported":false}"""),
        )
        assertEquals(
            Registration.Done(lockAfterMinutes = 5, supported = false, minVersion = "1.2.0", adminName = "Musu Kamara"),
            done,
        )
    }

    @Test
    fun anUnexpectedLockTimeFallsBackToOneMinute() {
        val done = ApiResponses.registration(
            200,
            json("""{"ok":true,"device":{"lockAfterMinutes":999},"minVersion":"x","supported":true}"""),
        )
        assertEquals(Registration.Done(lockAfterMinutes = 1, supported = true, minVersion = "1.0.0", adminName = null), done)
    }

    @Test
    fun turnsRefusalsIntoNextSteps() {
        assertEquals(Registration.SignedOut, ApiResponses.registration(401, json("""{"ok":false,"code":"signed-out"}""")))
        assertEquals(Registration.NeedsName, ApiResponses.registration(400, json("""{"ok":false,"code":"name_required"}""")))
        assertEquals(Registration.NeedsCode, ApiResponses.registration(403, json("""{"ok":false,"code":"needs_code"}""")))
        assertEquals(Registration.Removed, ApiResponses.registration(410, json("""{"ok":false,"code":"removed"}""")))
        assertEquals(Registration.OtherPerson, ApiResponses.registration(403, json("""{"ok":false,"code":"not_allowed"}""")))
        assertEquals(Registration.TooMany, ApiResponses.registration(409, json("""{"ok":false,"code":"too_many"}""")))
        assertEquals(Registration.Failed, ApiResponses.registration(500, json("""{"ok":false,"code":"failed"}""")))
        assertEquals(Registration.Failed, ApiResponses.registration(0, null))
    }

    @Test
    fun readsTheLowestSupportedVersion() {
        assertEquals("1.2.0", ApiResponses.minVersion(200, json("""{"ok":true,"minVersion":"1.2.0"}""")))
        assertNull(ApiResponses.minVersion(200, json("""{"ok":true,"minVersion":"soon"}""")))
        assertNull(ApiResponses.minVersion(503, json("""{"ok":false}""")))
        assertNull(ApiResponses.minVersion(0, null))
    }
}
