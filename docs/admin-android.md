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
   (migrations `0012_phones`, `0013_three_phones` and `0014_notifications`). It also runs by
   itself on Mondays and Thursdays. Run it again after a merge that adds a migration.
3. Check: `https://admin.corexlr.com/api/app/config` shows `{"ok":true,"minVersion":"1.0.0"}`.

## 1. Install Android Studio (once, about 30 minutes)

1. Download Android Studio from <https://developer.android.com/studio> and install it with
   the standard options. It downloads the Android SDK on first start.
2. Get the code: in GitHub, **Code**, then **Download ZIP**, and unzip it (or use GitHub
   Desktop if you have it).
3. In Android Studio choose **Open** and select the folder `apps/admin-android`. Wait until
   the status bar says the sync finished (the first time takes a few minutes).

## 1a. Connect notifications (once, about 20 minutes)

Android apps can receive notifications only through Google's Firebase. It is free. The app
works without this step, but then no notifications arrive.

**The Firebase project and the app's file**

1. Open <https://console.firebase.google.com> with your Corex Google account and create a
   project, for example `corex-admin`. Google Analytics is not needed.
2. In the project, add an **Android** app. Package name: `com.corexlr.admin` (exactly).
   Nickname: `Corex Admin`. Leave the signing certificate empty.
3. Download `google-services.json` and put it in the folder `apps/admin-android/app` of the
   project on your computer. Skip the remaining steps Firebase shows; they are done.
   The file is not secret, but Git ignores it so it stays out of the public repository.
   Put it there again if you download a new copy of the project.

**The key the admin sends with**

4. In Firebase: the gear, **Project settings**, **Service accounts**, **Generate new private
   key**. You get a second `.json` file. **This one is secret**: whoever has it can send
   notifications to the team's phones. Save it in your password manager, never in the
   project folder or a chat.
5. In Vercel, open the **corex-admin** project, **Settings**, **Environment Variables**. Add
   `FCM_SERVICE_ACCOUNT` for Production and paste the whole content of that second file.
6. Open **Deployments**, the three dots on the latest one, **Redeploy**.

**New website leads**

7. Make a random secret of at least 32 characters with your password manager. In Vercel, add
   it as `LEAD_NOTIFY_SECRET` to **both** the **corex-admin** and the **corex** (website)
   projects.
8. In the **corex** (website) project also add `LEAD_NOTIFY_URL` =
   `https://admin.corexlr.com/api/notify/lead`. Redeploy both.

**Check it:** once the app is on your phone, open **Settings, Phones and notifications** in
the admin and tap **Send a test notification**. If something is missing, it says what.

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
   keep or change the phone's name and tap **Finish setup**. When Android asks, tap
   **Allow** so notifications can arrive.
5. In the phone's own settings, choose to hide sensitive notifications on the lock screen
   (usually **Notifications**, **Notifications on lock screen**). A locked phone then shows
   only that Corex Admin has something new.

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

Notifications (block M4), after step 1a:

- [ ] **Finish setup** is followed by Android's question; **Allow** it.
- [ ] **Settings, Phones and notifications** says **Notifications on** for this phone.
- [ ] **Send a test notification** arrives while the app is open, in the background, and
      with the phone locked.
- [ ] On the locked phone it shows no details (if you chose to hide them).
- [ ] Tapping it asks for your face, fingerprint or PIN, then opens the right page.
- [ ] Send yourself a quote request from the website: **New website lead** arrives and opens
      that lead. (Delete or close the test lead afterwards.)
- [ ] Someone else records a payment: **Payment recorded** arrives on your phone, not theirs.
- [ ] Sign out in the app: a test sent from a computer no longer arrives.

**If notifications arrive late or stop:** some phones (Tecno, Infinix, Itel, Xiaomi and
others) stop apps in the background to save battery. In the phone's settings, open **Apps**,
**Corex Admin**, **Battery**, choose **Unrestricted** (or allow auto-start).
