package com.corexlr.admin

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.getSystemService
import androidx.core.net.toUri
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Corex Admin for Android (docs/admin-android-plan.md, block M2): the live admin in a
 * WebView limited to its own address, with native screens for first-time setup, no
 * connection and an unsupported app version. Sign-in and every rule stay on the server.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var policy: UrlPolicy
    private lateinit var prefs: AppPrefs
    private lateinit var api: AdminApi
    private lateinit var downloader: Downloader
    private lateinit var chooser: FileChooser
    private lateinit var offline: View
    private lateinit var update: View
    private lateinit var setup: View

    private val io: ExecutorService = Executors.newSingleThreadExecutor()
    private val startedAt = SystemClock.uptimeMillis()
    private var firstPageDone = false
    private var mainFrameFailed = false
    private var registered = false
    private var registering = false
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        // No screenshots, and a blank preview in recent apps (decision A6).
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        enableEdgeToEdge()
        setContentView(R.layout.activity_main)
        splash.setKeepOnScreenCondition { !firstPageDone && SystemClock.uptimeMillis() - startedAt < SPLASH_MAX_MS }

        val root = findViewById<View>(R.id.root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        policy = UrlPolicy(BuildConfig.ADMIN_URL)
        prefs = AppPrefs(this)
        web = findViewById(R.id.web)
        offline = findViewById(R.id.screen_offline)
        update = findViewById(R.id.screen_update)
        setup = findViewById(R.id.screen_setup)
        chooser = FileChooser(this)

        configureWebView()
        val userAgent = web.settings.userAgentString
        val cookies = WebCookies()
        api = AdminApi(policy.origin, userAgent, cookies)
        downloader = Downloader(this, userAgent, cookies)

        findViewById<Button>(R.id.offline_retry).setOnClickListener { retry() }
        findViewById<Button>(R.id.update_check).setOnClickListener { checkVersion() }
        findViewById<Button>(R.id.setup_finish).setOnClickListener { finishSetup() }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!setup.isVisible && !update.isVisible && web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(startPage(intent))
        }
        checkVersion()
        watchNetwork()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        policy.pageFor(intent.getStringExtra(EXTRA_PATH))?.let(web::loadUrl)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        networkCallback?.let { getSystemService<ConnectivityManager>()?.unregisterNetworkCallback(it) }
        io.shutdownNow()
        web.destroy()
        super.onDestroy()
    }

    /** A shortcut's page (S01), or the dashboard. */
    private fun startPage(intent: Intent?): String =
        policy.pageFor(intent?.getStringExtra(EXTRA_PATH)) ?: (policy.origin + "/")

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(web, false)
        }
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = true
            safeBrowsingEnabled = true
            userAgentString = "$userAgentString CorexAdminAndroid/${BuildConfig.VERSION_NAME}"
        }
        web.webViewClient = AdminClient()
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                chooser.show(callback, params)
                return true
            }
        }
        web.setDownloadListener { url, _, _, _, _ -> download(url) }
    }

    private inner class AdminClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            return when (policy.decide(url)) {
                UrlPolicy.Decision.IN_APP -> false
                UrlPolicy.Decision.EXTERNAL -> {
                    openOutside(request.url)
                    true
                }
                UrlPolicy.Decision.BLOCK -> true
            }
        }

        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
            mainFrameFailed = false
        }

        override fun onPageFinished(view: WebView, url: String) {
            firstPageDone = true
            if (!mainFrameFailed) offline.isVisible = false
            maybeRegister(url)
        }

        /** The WebView's engine stopped (for example low memory): start the screen again. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            mainFrameFailed = true
            firstPageDone = true
            offline.isVisible = true
        }
    }

    private fun openOutside(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_to_open, Toast.LENGTH_SHORT).show()
        }
    }

    private fun download(url: String) {
        if (!policy.isAdmin(url)) {
            if (policy.decide(url) == UrlPolicy.Decision.EXTERNAL) openOutside(url.toUri())
            return
        }
        io.execute {
            val saved = downloader.save(url, policy.origin)
            runOnUiThread {
                if (saved == null) {
                    Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
                    return@runOnUiThread
                }
                if (saved.inDownloads) {
                    Toast.makeText(this, getString(R.string.download_saved, saved.name), Toast.LENGTH_LONG).show()
                }
                val view = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(saved.uri, saved.mimeType)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                try {
                    startActivity(view)
                } catch (_: ActivityNotFoundException) {
                    if (!saved.inDownloads) Toast.makeText(this, R.string.no_app_to_open, Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    // Connection (S11): try again by hand, or by itself when the phone is back online.

    private fun retry() {
        val current = web.url
        if (current != null && policy.isAdmin(current)) web.reload() else web.loadUrl(startPage(null))
    }

    private fun watchNetwork() {
        val manager = getSystemService<ConnectivityManager>() ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread { if (offline.isVisible) retry() }
            }
        }
        manager.registerDefaultNetworkCallback(callback)
        networkCallback = callback
    }

    // App version (S12).

    private fun checkVersion() {
        io.execute {
            val minimum = api.minVersion()
            // No answer (offline): keep whatever the screen shows now.
            if (minimum != null) {
                runOnUiThread { showUpdate(!Versions.isSupported(BuildConfig.VERSION_NAME, minimum)) }
            }
        }
    }

    private fun showUpdate(needed: Boolean) {
        if (needed) {
            findViewById<TextView>(R.id.update_body).text = getString(R.string.update_body, BuildConfig.VERSION_NAME)
        }
        update.isVisible = needed
    }

    // Setting up this phone (S06) and linking the session to it (decision A2).

    private fun maybeRegister(url: String) {
        if (registered || registering || !policy.isAdmin(url) || policy.isSignedOutPage(url)) return
        register(null)
    }

    private fun register(name: String?) {
        registering = true
        val installId = prefs.installId
        io.execute {
            val result = api.register(installId, BuildConfig.VERSION_NAME, name)
            runOnUiThread {
                registering = false
                onRegistered(result, fromSetup = name != null)
            }
        }
    }

    private fun onRegistered(result: Registration, fromSetup: Boolean) {
        when (result) {
            is Registration.Done -> {
                registered = true
                prefs.lockAfterMinutes = result.lockAfterMinutes
                setup.isVisible = false
                if (!result.supported) showUpdate(true)
            }
            Registration.NeedsName -> showSetup()
            Registration.NeedsCode -> {
                setup.isVisible = false
                AlertDialog.Builder(this)
                    .setTitle(R.string.needs_code_title)
                    .setMessage(R.string.needs_code_body)
                    .setCancelable(false)
                    .setPositiveButton(R.string.needs_code_action) { _, _ -> signInAgain() }
                    .show()
            }
            Registration.Removed -> {
                // A new install secret makes this a new phone: set it up again (or, after a
                // trusted-device sign-in, sign in with the code first).
                setup.isVisible = false
                prefs.resetInstallId()
                AlertDialog.Builder(this)
                    .setTitle(R.string.removed_title)
                    .setMessage(R.string.removed_body)
                    .setCancelable(false)
                    .setPositiveButton(R.string.ok) { _, _ -> register(null) }
                    .show()
            }
            Registration.TooMany -> setupError(R.string.setup_too_many)
            Registration.SignedOut -> if (fromSetup) {
                setup.isVisible = false
                web.reload()
            }
            Registration.Failed -> if (fromSetup) setupError(R.string.setup_failed)
        }
    }

    private fun showSetup() {
        val name = findViewById<EditText>(R.id.setup_name)
        if (name.text.isNullOrBlank()) name.setText(defaultPhoneName())
        findViewById<TextView>(R.id.setup_error).isVisible = false
        resetFinishButton()
        setup.isVisible = true
    }

    private fun finishSetup() {
        val name = findViewById<EditText>(R.id.setup_name).text.toString().trim()
        if (name.isEmpty()) {
            setupError(R.string.setup_name_missing)
            return
        }
        findViewById<Button>(R.id.setup_finish).apply {
            isEnabled = false
            setText(R.string.setup_saving)
        }
        findViewById<TextView>(R.id.setup_error).isVisible = false
        register(name)
    }

    private fun setupError(message: Int) {
        resetFinishButton()
        findViewById<TextView>(R.id.setup_error).apply {
            setText(message)
            isVisible = true
        }
    }

    private fun resetFinishButton() {
        findViewById<Button>(R.id.setup_finish).apply {
            isEnabled = true
            setText(R.string.setup_finish)
        }
    }

    /** Clears this phone's sign-in (including a trusted-device cookie) and opens sign-in. */
    private fun signInAgain() {
        registered = false
        CookieManager.getInstance().removeAllCookies {
            CookieManager.getInstance().flush()
            web.clearHistory()
            web.loadUrl(policy.origin + "/login")
        }
    }

    private fun defaultPhoneName(): String {
        val maker = Build.MANUFACTURER.replaceFirstChar { it.titlecase(Locale.getDefault()) }
        val model = Build.MODEL
        val name = if (model.startsWith(maker, ignoreCase = true)) model else "$maker $model"
        return name.trim().take(60)
    }

    private companion object {
        const val EXTRA_PATH = "path"
        const val SPLASH_MAX_MS = 4_000L
    }
}
