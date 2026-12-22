# Corex Admin for Android: building, sharing and installing the app

This guide is for the owner. The app is the live Corex Admin (`admin.corexlr.com`) in a
small Android app with face unlock, notifications and shortcuts
(`docs/admin-android-plan.md`). Admin screens update by themselves; you only build a new
APK when the app itself changes.

You build and sign the APK on your own computer and keep the signing key (decision A8).
GitHub only checks that the app builds; it never publishes an APK.

## Before the first install

The app needs the server side of the plan (block M1) to be live:

1. Merge the work into `main`. Vercel deploys the admin by itself.
2. In GitHub, open **Actions**, then **Website database**, then **Run workflow**. With the
   repository variable `WEB_DB_PRODUCT=admin` (set at go-live) it adds the phone tables
   (migrations `0012_phones` and `0013_three_phones`). It also runs by itself on Mondays and
   Thursdays.
3. Check: `https://admin.corexlr.com/api/app/config` shows `{"ok":true,"minVersion":"1.0.0"}`.

## 1. Install Android Studio (once, about 30 minutes)

1. Download Android Studio from <https://developer.android.com/studio> and install it with
   the standard options. It downloads the Android SDK on first start.
2. Get the code: in GitHub, **Code**, then **Download ZIP**, and unzip it (or use GitHub
   Desktop if you have it).
3. In Android Studio choose **Open** and select the folder `apps/admin-android`. Wait until
   the status bar says the sync finished (the first time takes a few minutes).

## 2. Create the signing key (once)

Android only accepts an update to an app signed with the same key. Lose the key and
everyone has to uninstall the app and install it again.

1. In Android Studio: **Build**, **Generate Signed App Bundle or APK**, choose **APK**,
   **Next**.
2. Under **Key store path** choose **Create new**. Save the file somewhere private (not
   inside the project folder), for example `Documents/corex/corex-admin.jks`.
3. Choose a strong password for the key store and for the key (they may be the same).
   Alias: `corex-admin`. Validity: 50 years. Name: `Corex Digital Solutions`, country `LR`.
4. Save the `.jks` file and both passwords in your password manager. Never send them to
   anyone, never put them in the project folder, a chat or GitHub. The project's
   `.gitignore` refuses `.jks` files as a second guard.

## 3. Build the APK

1. **Build**, **Generate Signed App Bundle or APK**, **APK**, **Next**.
2. Pick your key store, enter the passwords, alias `corex-admin`, **Next**.
3. Choose **release**, **Create**.
4. When it finishes, click **locate**. The file is `app/release/app-release.apk`. Rename it,
   for example `corex-admin-1.0.0.apk`.

## 4. Install it on a phone

The app needs Android 9 or newer and a phone with a PIN, pattern or password.

1. Send the APK by WhatsApp or Google Drive (only to the team).
2. On the phone, tap the file. Android asks to allow installing apps from WhatsApp, Drive
   or the browser: tap **Settings**, allow it, go back and tap **Install**.
3. Google Play Protect may warn that the app is not from Google Play. Tap **More details**,
   then **Install anyway**. This is normal for an app shared as a file.
4. Open **Corex Admin**. Sign in with your password and the 6-digit code from your
   authenticator app (even on a phone you trusted before), then **Set up this phone**:
   keep or change the phone's name and tap **Finish setup**.

Each person can set up 3 phones. They appear in **Settings, Phones and notifications**,
where a lost phone can be removed from any device; it is signed out at once.

## 5. Updating

- **Admin changes** (new pages, fixes): nothing to do; the app shows the live admin.
- **App changes**: change `versionCode` (add 1) and `versionName` (for example `1.0.1`) in
  `apps/admin-android/app/build.gradle.kts`, build as in step 3 with the **same key**, and
  send the new file. Installing it over the old app keeps everyone signed in.
- If an old version must stop working (for example after a security fix), raise
  **Settings, Security, Lowest app version allowed** in the admin after sending the new
  file. Older apps then show **Update Corex Admin**.

## 6. Checklist for a new build

Run on one phone before sending a build to the team. The app itself (block M2):

- [ ] Sign in (password and code), **Set up this phone**, then the dashboard full screen
      with no browser bar.
- [ ] **Settings, Phones and notifications** shows this phone as **This phone**.
- [ ] The phone's back button goes back a page; on the dashboard it leaves the app, and
      opening it again returns to the same page.
- [ ] A WhatsApp or email button on a lead opens WhatsApp or the email app.
- [ ] **Download PDF** on an invoice saves it to Downloads and opens it.
- [ ] A client document upload: **Choose a file** works, and taking a photo works.
- [ ] Airplane mode: **No internet connection**; turn it off and the admin comes back by
      itself.
- [ ] Long-press the app icon: **Search**, **Add lead**, **Billing** and **Needs
      attention** each open the right page.
- [ ] A screenshot is refused, and the app looks blank in the recent apps list.
- [ ] Remove the phone in Settings from a computer: the app asks to sign in again.

The app lock (block M3), on two different phones if you can:

- [ ] Opening the app shows **Corex Admin is locked** and Android's unlock sheet by itself.
- [ ] Your face opens it. If the sheet never offers face, see the note below.
- [ ] A fingerprint opens it, and so does the phone's PIN (**Use phone PIN instead**).
- [ ] **Cancel** leaves it locked; the back button leaves the app without opening it.
- [ ] Back within a minute: no lock. Back after more than a minute, or after the screen was
      off that long: locked, and the page you were on is still there after unlocking.
- [ ] Set **Lock after** to **Immediately** in Settings, close and open the app: from then
      on every return is locked.
- [ ] Open a drop-down list (for example a lead's stage), leave for over a minute and come
      back: the lock covers the list.

**If face is never offered:** first check that face unlock is set up in the phone's
settings. If it is, the phone's maker keeps it for the phone's own lock screen and Android
lets no app use it. Nothing in Corex Admin can change that; use the fingerprint or PIN.

Notifications (block M4) are added in the next version.
