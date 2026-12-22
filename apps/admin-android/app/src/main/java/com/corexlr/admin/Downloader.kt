package com.corexlr.admin

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.URLUtil
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Invoice PDFs and CSV exports. The app downloads them itself, with the WebView's cookies,
 * and writes back any refreshed session cookie (see [WebCookies]). Files go to the
 * phone's Downloads (Android 10 and later) or the app's own folder (Android 9).
 */
class Downloader(
    private val context: Context,
    private val userAgent: String,
    private val cookies: WebCookies,
) {
    class Saved(val uri: Uri, val name: String, val mimeType: String, val inDownloads: Boolean)

    /** Run off the main thread. Null when the file could not be downloaded. */
    fun save(url: String, origin: String): Saved? {
        val connection = URL(url).openConnection() as HttpURLConnection
        return try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.setRequestProperty("User-Agent", userAgent)
            cookies.header(origin)?.let { connection.setRequestProperty("Cookie", it) }
            val status = connection.responseCode
            cookies.store(origin, connection)
            if (status != HttpURLConnection.HTTP_OK) return null
            val mime = connection.contentType?.substringBefore(';')?.trim()?.ifEmpty { null }
                ?: "application/octet-stream"
            val name = safeName(URLUtil.guessFileName(url, connection.getHeaderField("Content-Disposition"), mime))
            connection.inputStream.use { write(it, name, mime) }
        } catch (_: IOException) {
            null
        } finally {
            connection.disconnect()
        }
    }

    private fun write(input: InputStream, name: String, mime: String): Saved? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
            try {
                resolver.openOutputStream(uri)?.use { input.copyTo(it) } ?: throw IOException("No output")
            } catch (e: IOException) {
                resolver.delete(uri, null, null)
                throw e
            }
            resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            return Saved(uri, name, mime, inDownloads = true)
        }
        val folder = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: return null
        folder.mkdirs()
        val file = File(folder, name)
        file.outputStream().use { input.copyTo(it) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        return Saved(uri, name, mime, inDownloads = false)
    }

    private fun safeName(name: String): String =
        name.replace(Regex("""[\\/:*?"<>|\u0000-\u001f]"""), "_").take(120).ifBlank { "download" }

    private companion object {
        const val TIMEOUT_MS = 30_000
    }
}
