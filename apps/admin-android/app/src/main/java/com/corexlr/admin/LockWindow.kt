package com.corexlr.admin

import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.content.getSystemService
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.fragment.app.FragmentActivity

/**
 * The app lock on screen (mock-ups S02, S03 and S13). It is a full-screen window of its
 * own, so it also covers what Android draws in separate windows for the page, such as an
 * open drop-down list with client names. Android's own sheet confirms the person with
 * their face, fingerprint or the phone's PIN, pattern or password.
 *
 * Create in the activity's onCreate: the prompt's result finds its way back from there.
 */
class LockWindow(
    private val activity: FragmentActivity,
    private val lock: AppLock,
    private val prefs: AppPrefs,
    private val onUnlocked: () -> Unit,
) {
    private val keyguard = activity.getSystemService<KeyguardManager>()
    private var asking = false
    private var askOnResume = false

    private val dialog = ComponentDialog(activity, R.style.Theme_CorexAdmin_Lock).apply {
        setContentView(R.layout.window_lock)
        setCancelable(false)
        // Back leaves the app; it never opens it.
        onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                activity.moveTaskToBack(true)
            }
        })
        window?.apply {
            addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            WindowCompat.setDecorFitsSystemWindows(this, false)
        }
    }

    private val lockScreen: View = dialog.findViewById(R.id.screen_lock)
    private val noLockScreen: View = dialog.findViewById(R.id.screen_no_lock)
    private val message: TextView = dialog.findViewById(R.id.lock_message)
    private val admin: TextView = dialog.findViewById(R.id.lock_admin)

    private val prompt = BiometricPrompt(
        activity,
        ContextCompat.getMainExecutor(activity),
        object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                asking = false
                unlock()
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                asking = false
                if (errorCode in CANCELLED) message.setText(R.string.lock_body) else message.text = errString
            }
        },
    )

    init {
        // The colour of each screen reaches behind the status and gesture bars.
        for (screen in listOf(lockScreen, noLockScreen)) {
            val bottom = screen.paddingBottom
            ViewCompat.setOnApplyWindowInsetsListener(screen) { view, insets ->
                val bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
                )
                view.setPadding(view.paddingLeft, bars.top, view.paddingRight, bottom + bars.bottom)
                insets
            }
        }
        // A tap always asks again, even if an earlier prompt never appeared.
        dialog.findViewById<Button>(R.id.lock_unlock).setOnClickListener { ask(pinOnly = false) }
        dialog.findViewById<Button>(R.id.lock_pin).setOnClickListener { ask(pinOnly = true) }
        dialog.findViewById<Button>(R.id.no_lock_settings).setOnClickListener { openPhoneSettings() }
        dialog.findViewById<Button>(R.id.no_lock_retry).setOnClickListener { onResume() }
    }

    /** Whether the phone itself has a PIN, pattern or password. Unknown counts as no. */
    fun isPhoneSecure(): Boolean = keyguard?.isDeviceSecure == true

    fun show() {
        update()
        // Ask by itself once each time the app comes to the front, not after "Cancel".
        if (!asking) askOnResume = true
        if (!dialog.isShowing) dialog.show()
    }

    fun onResume() {
        update()
        if (askOnResume && isPhoneSecure()) {
            askOnResume = false
            ask(pinOnly = false)
        }
    }

    fun dismiss() = dialog.dismiss()

    internal fun unlock() {
        // The PIN may have been removed while the prompt was open.
        if (!isPhoneSecure()) return update()
        lock.unlock()
        dialog.dismiss()
        onUnlocked()
    }

    private fun update() {
        val secure = isPhoneSecure()
        lockScreen.isVisible = secure
        noLockScreen.isVisible = !secure
        dialog.window?.let {
            WindowCompat.getInsetsController(it, it.decorView).apply {
                isAppearanceLightStatusBars = !secure
                isAppearanceLightNavigationBars = !secure
            }
        }
        val name = prefs.adminName
        admin.isVisible = name != null
        admin.text = name?.let { activity.getString(R.string.lock_signed_in_as, it) }
    }

    private fun ask(pinOnly: Boolean) {
        if (!isPhoneSecure()) return update()
        asking = true
        message.setText(R.string.lock_body)
        // Before Android 11 the PIN cannot be asked for alone; the shared sheet offers it.
        val allowed = if (pinOnly && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            DEVICE_CREDENTIAL
        } else {
            BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        }
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(activity.getString(R.string.lock_prompt_title))
                .setAllowedAuthenticators(allowed)
                // A recognised face opens the app without a second tap.
                .setConfirmationRequired(false)
                .build(),
        )
    }

    private fun openPhoneSettings() {
        for (action in listOf(Settings.ACTION_SECURITY_SETTINGS, Settings.ACTION_SETTINGS)) {
            try {
                activity.startActivity(Intent(action))
                return
            } catch (_: ActivityNotFoundException) {
                // Try the general settings next.
            }
        }
    }

    private companion object {
        val CANCELLED = setOf(
            BiometricPrompt.ERROR_USER_CANCELED,
            BiometricPrompt.ERROR_NEGATIVE_BUTTON,
            BiometricPrompt.ERROR_CANCELED,
        )
    }
}
