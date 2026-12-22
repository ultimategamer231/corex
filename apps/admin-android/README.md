# Corex Admin for Android

The Corex Admin (`apps/admin`) in a native Android shell: plan and decisions in
`docs/admin-android-plan.md`, mock-ups in `docs/mockup-admin-android/`, the owner's build
and install guide in `docs/admin-android.md`. Plain Kotlin with AndroidX (decision A1); not
part of the pnpm workspace.

## How it works

- `MainActivity`: one WebView that may show only the admin's origin (`UrlPolicy`); other
  web, email, phone and WhatsApp links open in the phone's apps; `javascript:`, `intent:`,
  `file:`, `content:`, `data:` and `blob:` are refused. No JavaScript bridge.
- Native screens over the WebView: first-time setup (mock-up S06), no connection (S11),
  update needed (S12). Splash screen, Android back button, screenshots blocked
  (`FLAG_SECURE`), no backups, HTTPS only.
- `AdminApi` calls `POST /api/app/device` (sets the phone up, links the session, returns
  the lock time and whether this version is supported) and `GET /api/app/config` with the
  WebView's cookies and the `x-corex-app: android` header, and writes refreshed session
  cookies back to the WebView (`WebCookies`).
- `Downloader` saves PDFs and CSV exports itself, with the same cookies, to Downloads
  (Android 10+) or the app's folder (Android 9), then opens them. `FileChooser` serves file
  inputs, with the camera when images are accepted.
- Home-screen shortcuts (`res/xml/shortcuts.xml`) pass an admin path, checked by
  `UrlPolicy.pageFor`.

- App lock: `AppLock` holds the rules (locked at every process start and after the
  "Lock after" time); `LockWindow` is a full-screen window above everything the page can
  open, with Android's own unlock sheet (face, fingerprint, PIN) and the "Set a screen lock
  first" screen (S13). Downloads and messages wait in `onceUnlocked`.

- Notifications: `PushService` and `PushTokens` (Firebase Cloud Messaging), `Notifications`
  (one channel per kind, private on a locked phone). Android's permission is asked once,
  after setup. The token goes to the admin only for a phone that is set up; a refusal is
  reported too. A tap opens the `path` in the message, checked by `UrlPolicy`, behind the
  lock. `app/google-services.json` is added by the owner; without it the app builds and runs
  but gets no notifications.

## Commands

Needs JDK 17 or newer and the Android SDK (`ANDROID_HOME`, or `sdk.dir` in
`local.properties`; Android Studio sets both up).

```bash
./gradlew testDebugUnitTest          # JVM tests, including the real screens (Robolectric, fake admin server)
./gradlew lintDebug                  # Android lint
./gradlew assembleDebug              # debug APK, app/build/outputs/apk/debug
./gradlew installDebug -PadminUrl=http://10.0.2.2:3008   # debug build against a local admin from the emulator
```

Release builds always open `https://admin.corexlr.com` and are signed only by the owner
(`docs/admin-android.md`). CI (`.github/workflows/admin-android.yml`) runs lint, the unit
tests and both builds, and publishes nothing.
