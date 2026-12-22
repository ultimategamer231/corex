package com.corexlr.admin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlPolicyTest {
    private val policy = UrlPolicy("https://admin.corexlr.com")

    @Test
    fun adminPagesStayInTheApp() {
        assertEquals(UrlPolicy.Decision.IN_APP, policy.decide("https://admin.corexlr.com/"))
        assertEquals(UrlPolicy.Decision.IN_APP, policy.decide("https://admin.corexlr.com/leads/1?tab=notes#top"))
        assertEquals(UrlPolicy.Decision.IN_APP, policy.decide("https://ADMIN.corexlr.com:443/settings"))
        assertEquals("https://admin.corexlr.com", policy.origin)
    }

    @Test
    fun lookalikeAddressesAreNotTheAdmin() {
        for (url in listOf(
            "http://admin.corexlr.com/",
            "https://admin.corexlr.com.evil.example/",
            "https://evil.example/admin.corexlr.com",
            "https://admin.corexlr.com@evil.example/",
            "https://admin.corexlr.com:8443/",
            "https://corexlr.com/",
        )) {
            assertFalse(url, policy.isAdmin(url))
            assertEquals(url, UrlPolicy.Decision.EXTERNAL, policy.decide(url))
        }
    }

    @Test
    fun otherAppsOpenOutsideAndDangerousSchemesAreRefused() {
        for (url in listOf("https://wa.me/231770021026", "mailto:hello@corexlr.com", "tel:+231770021026")) {
            assertEquals(url, UrlPolicy.Decision.EXTERNAL, policy.decide(url))
        }
        for (url in listOf(
            "javascript:alert(1)",
            "intent://scan/#Intent;scheme=zxing;end",
            "file:///data/data/com.corexlr.admin/shared_prefs/corex_admin.xml",
            "content://com.android.contacts/contacts",
            "data:text/html,<script>alert(1)</script>",
            "blob:https://admin.corexlr.com/123",
            "not a url",
        )) {
            assertEquals(url, UrlPolicy.Decision.BLOCK, policy.decide(url))
        }
    }

    @Test
    fun shortcutPathsMustBePlainAdminPaths() {
        assertEquals("https://admin.corexlr.com/leads/new", policy.pageFor("/leads/new"))
        assertEquals("https://admin.corexlr.com/#search", policy.pageFor("/#search"))
        assertNull(policy.pageFor(null))
        assertNull(policy.pageFor("leads"))
        assertNull(policy.pageFor("//evil.example/"))
        assertNull(policy.pageFor("/\\evil.example"))
        assertNull(policy.pageFor("@evil.example/"))
    }

    @Test
    fun knowsTheSignedOutPages() {
        assertTrue(policy.isSignedOutPage("https://admin.corexlr.com/login"))
        assertTrue(policy.isSignedOutPage("https://admin.corexlr.com/login/verify"))
        assertTrue(policy.isSignedOutPage("https://admin.corexlr.com/invite/abc"))
        assertTrue(policy.isSignedOutPage("https://admin.corexlr.com/i/token"))
        assertFalse(policy.isSignedOutPage("https://admin.corexlr.com/"))
        assertFalse(policy.isSignedOutPage("https://admin.corexlr.com/invoices"))
        assertFalse(policy.isSignedOutPage("https://admin.corexlr.com/loginx"))
    }

    @Test
    fun aLocalDebugAdminWorksTheSameWay() {
        val local = UrlPolicy("http://10.0.2.2:3008")
        assertEquals(UrlPolicy.Decision.IN_APP, local.decide("http://10.0.2.2:3008/leads"))
        assertEquals(UrlPolicy.Decision.EXTERNAL, local.decide("http://10.0.2.2:3000/"))
    }
}
