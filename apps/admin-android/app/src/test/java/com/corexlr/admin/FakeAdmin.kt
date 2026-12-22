package com.corexlr.admin

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLConnection
import java.net.URLStreamHandler
import java.util.concurrent.CopyOnWriteArrayList

/** Answers every HTTP call the app makes in a test, so none reaches the live admin. */
object FakeAdmin {
    class Answer(val status: Int, val body: String, val headers: Map<String, String> = emptyMap())

    @Volatile
    var answer: (path: String) -> Answer = { Answer(503, "{}") }

    /** `METHOD /path body` of each call. */
    val calls = CopyOnWriteArrayList<String>()

    private var installed = false

    @Synchronized
    fun install() {
        if (installed) return
        URL.setURLStreamHandlerFactory { protocol ->
            if (protocol == "http" || protocol == "https") Handler() else null
        }
        installed = true
    }

    private class Handler : URLStreamHandler() {
        override fun openConnection(url: URL): URLConnection = Connection(url)
    }

    private class Connection(url: URL) : HttpURLConnection(url) {
        private val sent = ByteArrayOutputStream()
        private val reply: Answer by lazy {
            calls += "$requestMethod ${url.path} $sent".trim()
            answer(url.path)
        }

        override fun connect() = Unit

        override fun disconnect() = Unit

        override fun usingProxy() = false

        override fun getOutputStream(): OutputStream = sent

        override fun getResponseCode() = reply.status

        override fun getInputStream(): InputStream = ByteArrayInputStream(reply.body.toByteArray())

        override fun getErrorStream(): InputStream = getInputStream()

        override fun getHeaderFields(): Map<String, List<String>> = reply.headers.mapValues { listOf(it.value) }

        override fun getHeaderField(name: String): String? =
            reply.headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value

        override fun getContentType(): String? = getHeaderField("Content-Type")
    }
}
