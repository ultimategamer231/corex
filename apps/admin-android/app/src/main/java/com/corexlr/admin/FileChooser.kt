package com.corexlr.admin

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import java.io.File

/**
 * File inputs in the admin, for example a client document: choose a file, or take a
 * photo with the camera app when images are accepted. Create in onCreate.
 */
class FileChooser(private val activity: ComponentActivity) {
    private var pending: ValueCallback<Array<Uri>>? = null
    private var photo: File? = null
    private var photoUri: Uri? = null

    private val launcher =
        activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            finish(result.resultCode, result.data)
        }

    fun show(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams) {
        pending?.onReceiveValue(null)
        pending = callback
        photo = null
        photoUri = null
        val extras = if (acceptsImages(params.acceptTypes)) listOfNotNull(cameraIntent()) else emptyList()
        val chooser = Intent.createChooser(params.createIntent(), activity.getString(R.string.choose_file))
        if (extras.isNotEmpty()) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extras.toTypedArray())
        try {
            launcher.launch(chooser)
        } catch (_: ActivityNotFoundException) {
            finish(Activity.RESULT_CANCELED, null)
        }
    }

    private fun finish(resultCode: Int, data: Intent?) {
        val callback = pending ?: return
        pending = null
        var uris: Array<Uri>? = null
        if (resultCode == Activity.RESULT_OK) {
            val clip = data?.clipData
            uris = when {
                clip != null && clip.itemCount > 0 -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                data?.data != null -> arrayOf(data.data!!)
                (photo?.length() ?: 0L) > 0L -> photoUri?.let { arrayOf(it) }
                else -> null
            }
        }
        callback.onReceiveValue(uris)
    }

    private fun cameraIntent(): Intent? {
        val folder = File(activity.cacheDir, "camera").apply { mkdirs() }
        folder.listFiles()?.forEach { it.delete() }
        val file = File(folder, "photo-${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.files", file)
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (intent.resolveActivity(activity.packageManager) == null) return null
        photo = file
        photoUri = uri
        return intent
    }

    private fun acceptsImages(types: Array<String>?): Boolean {
        val accepted = types.orEmpty().flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
        return accepted.isEmpty() ||
            accepted.any { it == "*/*" || it.startsWith("image/") || it in IMAGE_EXTENSIONS }
    }

    private companion object {
        val IMAGE_EXTENSIONS = setOf(".jpg", ".jpeg", ".png", ".webp")
    }
}
