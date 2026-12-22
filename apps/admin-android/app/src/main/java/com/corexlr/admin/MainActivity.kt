package com.corexlr.admin

import android.Manifest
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
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.getSystemService
import androidx.core.net.toUri
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isInvisible
import androidx.core.view.isVisible
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Corex Admin for Android (docs/admin-android-plan.md): the live admin in a WebView
 * limited to its own address, behind the app lock, with native screens for first-time
 * setup, no connection and an unsupported app version. Sign-in and every rule stay on the
 * server.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var content: View
    private lateinit var loading: View
    private lateinit var lockWindow: LockWindow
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
    private var firstPageDone = false
    private var mainFrameFailed = false
    private var registered = false
    private var registering = false
    private var registeredAt = 0L
    private var retriedAsNewPhone = false

    /** What must wait for the person to unlock: opening a file, showing a message. */
    private val whenUnlocked = ArrayDeque<() -> Unit>()
    private val askForNotifications =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { syncNotifications() }
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        // No screenshots, and a blank preview in recent apps (decision A6).
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        enableEdgeToEdge()
        setContentView(R.layout.activity_main)

        val root = findViewById<View>(R.id.root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        Notifications.createChannels(this)
        policy = UrlPolicy(BuildConfig.ADMIN_URL)
        prefs = AppPrefs(this)
        content = findViewById(R.id.content)
        loading = findViewById(R.id.loading)
        web = findViewById(R.id.web)
        offline = findViewById(R.id.screen_offline)
        update = findViewById(R.id.screen_update)
        setup = findViewById(R.id.screen_setup)
        chooser = FileChooser(this)
        lockWindow = LockWindow(this, lock, prefs, ::onUnlocked)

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

    override fun onStart() {
        super.onStart()
        lock.onReturned(prefs.lockAfterMinutes, lockWindow.isPhoneSecure())
        content.isInvisible = lock.isLocked
        if (lock.isLocked) lockWindow.show()
    }

    override fun onResume() {
        super.onResume()
        if (lock.isLocked) lockWindow.onResume()
    }

    override fun onStop() {
        lock.onLeft()
        // Hidden until onStart decides, so nothing flashes before the lock shows.
        content.isInvisible = true
        super.onStop()
    }

    /** What happens after Android confirmed the person; tests cannot show a face. */
    @VisibleForTesting
    internal fun confirmedForTest() = lockWindow.unlock()

    private fun onUnlocked() {
        content.isInvisible = false
        while (whenUnlocked.isNotEmpty()) whenUnlocked.removeFirst()()
        // The lock time, the app version and a removed phone are checked again each time.
        if (SystemClock.elapsedRealtime() - registeredAt > REFRESH_MS) {
            registered = false
            web.url?.let(::maybeRegister)
            checkVersion()
        }
    }

    /** Runs [action] on the main thread once the app is unlocked, unless it has closed. */
    private fun onceUnlocked(action: () -> Unit) = onMain {
        if (lock.isLocked) whenUnlocked.addLast(action) else action()
    }

    private fun onMain(action: () -> Unit) = runOnUiThread { if (!isDestroyed) action() }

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
        lockWindow.dismiss()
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
            onFirstPage()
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
            onFirstPage()
            offline.isVisible = true
        }
    }

    private fun onFirstPage() {
        if (firstPageDone) return
        firstPageDone = true
        loading.isVisible = false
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
            onceUnlocked {
                if (saved == null) {
                    Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show()
                    return@onceUnlocked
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
                onMain { if (offline.isVisible) retry() }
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
                onMain { showUpdate(!Versions.isSupported(BuildConfig.VERSION_NAME, minimum)) }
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
            onMain {
                registering = false
                onRegistered(result, fromSetup = name != null)
            }
        }
    }

    private fun onRegistered(result: Registration, fromSetup: Boolean) {
        when (result) {
            is Registration.Done -> {
                registered = true
                registeredAt = SystemClock.elapsedRealtime()
                prefs.lockAfterMinutes = result.lockAfterMinutes
                prefs.adminName = result.adminName
                setup.isVisible = false
                if (!result.supported) showUpdate(true) else onceUnlocked(::startNotifications)
            }
            Registration.NeedsName -> showSetup()
            Registration.NeedsCode -> {
                setup.isVisible = false
                onceUnlocked {
                    AlertDialog.Builder(this)
                        .setTitle(R.string.needs_code_title)
                        .setMessage(R.string.needs_code_body)
                        .setCancelable(false)
                        .setPositiveButton(R.string.needs_code_action) { _, _ -> signInAgain() }
                        .show()
                }
            }
            Registration.Removed -> {
                // A new install secret makes this a new phone: set it up again (or, after a
                // trusted-device sign-in, sign in with the code first).
                setup.isVisible = false
                prefs.resetInstallId()
                onceUnlocked {
                    AlertDialog.Builder(this)
                        .setTitle(R.string.removed_title)
                        .setMessage(R.string.removed_body)
                        .setCancelable(false)
                        .setPositiveButton(R.string.ok) { _, _ -> register(null) }
                        .show()
                }
            }
            Registration.OtherPerson -> if (!retriedAsNewPhone) {
                // For whoever signed in now this is a new phone. Once only, so a refusal
                // for another reason cannot repeat.
                retriedAsNewPhone = true
                prefs.resetInstallId()
                register(null)
            }
            Registration.TooMany -> setupError(R.string.setup_too_many)
            Registration.SignedOut -> if (fromSetup) {
                setup.isVisible = false
                web.reload()
            }
            Registration.Failed -> if (fromSetup) setupError(R.string.setup_failed)
        }
    }

    /** Android's question (S07) once, right after setup; then the push token to the admin. */
    private fun startNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !Notifications.allowed(this) &&
            !prefs.askedForNotifications
        ) {
            prefs.askedForNotifications = true
            askForNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            syncNotifications()
        }
    }

    private fun syncNotifications() {
        val allowed = Notifications.allowed(this)
        val installId = prefs.installId
        io.execute { PushTokens.sync(api, installId, allowed) }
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
        prefs.adminName = null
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

    internal companion object {
        /** One lock for the whole process: a new process always starts locked. */
        internal val lock = AppLock(SystemClock::elapsedRealtime)

        /** The admin page to open: from a shortcut, or the data of a notification. */
        internal const val EXTRA_PATH = "path"
        private const val REFRESH_MS = 60_000L
    }
}
