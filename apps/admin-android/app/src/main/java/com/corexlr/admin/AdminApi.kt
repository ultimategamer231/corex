package com.corexlr.admin

import android.webkit.CookieManager
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Header the admin requires on the app's own calls (apps/admin/lib/app-device.ts). */
const val APP_HEADER = "x-corex-app"
const val APP_HEADER_VALUE = "android"

/**
 * The WebView's cookies, so the app's own calls use the same signed-in session. Cookies
 * the admin sends back (a refreshed session) are written back to the WebView: dropping
 * them would leave the WebView with a sign-in the server has already replaced.
 */
class WebCookies(private val manager: CookieManager = CookieManager.getInstance()) {
    fun header(url: String): String? = manager.getCookie(url)

    fun store(url: String, connection: HttpURLConnection) {
        val setCookies = connection.headerFields.entries
            .filter { it.key.equals("Set-Cookie", ignoreCase = true) }
            .flatMap { it.value }
        if (setCookies.isEmpty()) return
        for (cookie in setCookies) manager.setCookie(url, cookie)
        manager.flush()
    }
}

/** Calls to the admin's routes for the app. Run off the main thread. */
class AdminApi(
    private val origin: String,
    private val userAgent: String,
    private val cookies: WebCookies,
) {
    fun minVersion(): String? {
        val response = request("GET", "/api/app/config", null)
        return ApiResponses.minVersion(response.status, response.json)
    }

    /**
     * Sets this phone up or refreshes it. [notifications] false tells the admin that
     * Android does not let the app show any, so none are sent; null leaves it as it is.
     */
    fun register(
        installId: String,
        appVersion: String,
        name: String? = null,
        pushToken: String? = null,
        notifications: Boolean? = null,
    ): Registration {
        val body = JSONObject().put("installId", installId).put("appVersion", appVersion)
        if (name != null) body.put("name", name)
        if (pushToken != null) body.put("pushToken", pushToken)
        if (notifications != null) body.put("notifications", notifications)
        val response = request("POST", "/api/app/device", body.toString())
        return ApiResponses.registration(response.status, response.json)
    }

    private class Response(val status: Int, val json: JSONObject?)

    private fun request(method: String, path: String, body: String?): Response {
        val connection = URL(origin + path).openConnection() as HttpURLConnection
        return try {
            connection.requestMethod = method
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.setRequestProperty("User-Agent", userAgent)
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty(APP_HEADER, APP_HEADER_VALUE)
            cookies.header(origin)?.let { connection.setRequestProperty("Cookie", it) }
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toByteArray()) }
            }
            val status = connection.responseCode
            cookies.store(origin, connection)
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val text = stream?.bufferedReader()?.use { it.readText() }
            Response(status, text?.let { runCatching { JSONObject(it) }.getOrNull() })
        } catch (_: IOException) {
            Response(0, null)
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val TIMEOUT_MS = 15_000
    }
}
