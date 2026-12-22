# Corex Admin for Android: plan

Approved by the owner on 22 December 2026, with every recommendation in Section 11 (A1 to
A10), and later at most 3 phones per person.

## Status (22 December 2026)

| Block                     | State        | What it achieved                                                                                                                                           |
| ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Server groundwork      | Merged (#55) | Phones, lock time and notification choices in Settings; phones stay signed in 7 days unused, 30 at most; removing a phone signs it out at once             |
| M2 App shell              | Merged (#55) | The admin full screen in a Kotlin app that opens nothing else; setup, no-connection and update screens; downloads, uploads, shortcuts; screenshots blocked |
| M3 App lock               | Merged (#56) | Face, fingerprint or phone PIN every time it opens and after the chosen time away; refuses phones without a screen lock                                    |
| M4 Notifications          | Merged (#57) | New website lead, payment by someone else, system down or back up, daily summary; no client names or amounts; a test button in Settings                    |
| M5 Hardening and handover | Not started  | Section 9a                                                                                                                                                 |

**Tested:** 296 database tests, 135 admin and website browser tests (with a stand-in for
Firebase), 35 app tests (15 of them on the real screens), Android lint and release builds.

**Not tested yet, needs a phone and the owner's Firebase project:** the app on a real
phone, real face unlock and fingerprint, real notifications. The checklist is in
[`admin-android.md`](admin-android.md), step 6; the owner's steps in order are in
[`owner-todo.md`](owner-todo.md).

Mock-ups: [`docs/mockup-admin-android/screens.png`](mockup-admin-android/screens.png)
(source: `screens.html` in the same folder). Screen numbers below (S01 to S13) refer to it.

## 1. What we are building

A native Android app for Corex Admin (`admin.corexlr.com`) for the Corex team (about 5
people). It shows the live admin full screen and adds three things the browser cannot:

| Goal              | What it means in the app                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Quick access**  | Tap the icon and you are on the dashboard, already signed in, after face unlock. Long-press the icon for Search, Add lead, Billing and Needs attention (S01).                        |
| **Face unlock**   | The app locks itself when opened and after a set time away. Face, fingerprint or the phone's PIN unlocks it (S02, S03).                                                              |
| **Notifications** | New website leads, payments recorded by others, client systems going down or coming back, and an optional 07:00 summary arrive on the phone (S09, S10). Tapping one opens that page. |

Every admin screen after unlock is the existing one (S04, S05). New admin features go into
the website as usual and reach the app without a new APK.

The owner builds and signs the APK on their own computer and keeps the signing key. The
file is shared directly (WhatsApp or Drive), not through Google Play.

## 2. How it works

```
 Phone                                                   Vercel / Supabase / Google
┌───────────────────────────────────────┐
│ Corex Admin app (Kotlin)               │
│  ┌─────────────────────────────────┐   │   HTTPS    ┌──────────────────────────────┐
│  │ App lock screen (native, on top) │   │ ─────────▶ │ admin.corexlr.com (apps/admin)│
│  ├─────────────────────────────────┤   │            │  existing pages               │
│  │ WebView: admin.corexlr.com only  │   │            │  + Settings: Phones and       │
│  └─────────────────────────────────┘   │            │    notifications (new)        │
│  Shortcuts, downloads, uploads,        │            │  + /api/app/* (new)           │
│  offline and update screens (native)   │            └──────────────┬───────────────┘
│  Push receiver (Firebase Messaging)    │ ◀── push ── Firebase Cloud │ sends via FCM
└───────────────────────────────────────┘             Messaging ◀────┘ (Google, free)
```

- **The app is a small native shell.** One Android screen holds a WebView that may only
  show `https://admin.corexlr.com`. Any other link (WhatsApp, email, phone numbers, the
  website, client view links) opens in the phone's own apps. Sign-in, data and every rule
  stay on the server, exactly as today.
- **Native parts:** the lock screen, the first-time setup screen (S06), the no-connection,
  update and no-screen-lock screens (S11 to S13), home-screen shortcuts, file downloads
  (invoice PDFs, CSV exports, documents), file uploads (choose a file or take a photo),
  the Android back button, and notifications.
- **No bridge between the web page and the phone.** The admin page cannot call phone
  features. The app talks to the admin only through a few new server routes (Section 5),
  using the same signed-in session as the page. This keeps the attack surface small.
- **Nothing from the admin is stored for offline use.** The admin has no service worker,
  and the app keeps only its own settings (lock time, install id).

## 3. Face unlock and staying signed in

### 3.1 The app lock

- Appears when the app opens, and when you come back after the **Lock after** time
  (Immediately, 1 minute, 5 minutes or 15 minutes; default **1 minute**). It covers the
  page underneath, so nothing shows until you unlock, and your place in the admin is kept.
- Uses Android's own unlock sheet (S03): face, fingerprint, or the phone's PIN, pattern or
  password as a fallback, so nobody is locked out when face unlock fails.
- **Always on** (recommended, decision A3): there is no switch to turn it off (S06, S08).
- The app will not open on a phone with no screen lock (S13), because then anyone holding
  the phone could open the admin.

> **Honest limits.** Android sorts face unlock into classes, and the phone's maker decides
> which one a phone gets. On some phones, often cheaper ones with a camera-only face
> unlock, Android keeps it for the phone's own lock screen and no app can use it: Corex
> Admin then asks for the fingerprint or PIN instead. On many others apps can use it, but
> Android does not let it protect encryption keys. So the app lock is a strong gate on the
> phone, not a proof sent to the server. That is why the server still decides how long a
> phone stays signed in (3.2), and why removing a phone (Section 6) ends its access at once.

### 3.2 How long a phone stays signed in (decision A2: this changes sign-in rules)

Today a session ends after the inactivity limit in Settings (default 4 hours), and a
trusted device only skips the authenticator code, not the password. For "quick access" that
means typing the password most mornings.

| Option                              | What it means                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Keep today's rules**           | Nothing changes on the server. After 4 hours without use, sign in again with the password. Face unlock is an extra lock only.                                                                                                                                                                   |
| **B. Phone sessions (recommended)** | A phone set up in the app, after a full sign-in with password **and** authenticator code, stays signed in until it is unused for **7 days**, or for **30 days** at most (the trusted-device setting). The app lock replaces the 4-hour rule on that phone only. Computers keep the 4-hour rule. |

With B, the database check that already guards every request (AUTH-01: `admin_sessions`)
learns one more case: a session linked to a registered, not removed phone uses the phone
limits. Removing the phone or the person ends it immediately (AUTH-07 still holds).

## 4. Notifications

### 4.1 What is sent

| Kind                              | When                                                                                | Text (no client names or amounts, decision A4)          | Opens         | Default |
| --------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------- | ------- |
| **New website lead**              | Right after the website's quote form saves a lead                                   | "New website lead" / "Tap to open the lead."            | That lead     | On      |
| **Payment recorded**              | When another team member records a payment (not sent to the person who recorded it) | "Payment recorded" / "[Admin name] recorded a payment." | The invoice   | On      |
| **Client system down or back up** | When the 10-minute status check sees a change (it already emails today)             | "A system is down" / "A system is back up"              | System status | On      |
| **Daily summary**                 | 07:00 Monrovia, with the daily job, only when something needs attention             | "Today in Corex Admin" / "4 items need your attention." | Dashboard     | Off     |

Each person picks their own kinds in **Settings, Phones and notifications** (S08). Each kind
is also its own Android notification channel, so it can be muted from the phone's settings.

### 4.2 Privacy

- Push messages pass through Google's Firebase Cloud Messaging. The text therefore carries
  no client names, amounts or phone numbers; the details load after unlock.
- Notifications are marked **private**: a locked phone shows "Corex Admin" and "Contents
  hidden" (S09) on phones set to hide sensitive notification content (a phone setting the
  setup guide asks each person to turn on).
- Tapping a notification always goes through the app lock first, then to the page.

### 4.3 How it is sent

- The admin server sends with Firebase's HTTP v1 API, signing its request with
  `node:crypto` (no Firebase package on the server).
- Push tokens are stored per phone; only the server can read them. Tokens that Firebase
  reports as gone are deleted.
- New website leads: the website's quote action already emails the team. It will also call
  a new admin route with a shared secret (the same pattern as demo visits), which sends the
  push. If the call fails, the lead and its email are unaffected.

## 5. Changes in `apps/admin` (the website side)

- **Migration `admin/0012_phones.sql`**
  - `admin_devices`: id, admin, phone name, app version, install id (hashed), push token
    (server only), lock-after minutes, last used, removed at. Admins see and edit their own
    rows; the team list shows counts. Audited (CORE-03 style) and never hard-deleted.
  - `notification_prefs`: per admin and kind, on or off.
  - Settings: lowest supported app version.
  - If decision A2 is B: `admin_sessions` gains the device link, and the session check uses
    the phone limits for linked sessions.
- **At most 3 phones per person** (owner, 22 December 2026). A fourth is refused until one
  is removed.
- **Routes for the app** (`/api/app/*`, all behind the existing sign-in checks except where
  noted): register or update this phone, read this phone's settings, record a push token,
  and a public `config` that returns only the lowest supported version (S12).
- **Settings, Phones and notifications** (new section, S08): this phone (name, version,
  lock-after), notification kinds, your other phones with **Remove**.
- **Settings, Team:** each person's phones, with **Remove** and **Sign out all phones**.
- **Activity log:** phone added, phone removed, notification choices changed, lowest
  version changed.
- **Senders:** payment recorded (in `recordPayment`), status change (in the status cron),
  daily summary (in the daily job), website lead (new route).

## 6. Security

| Topic                | Rule                                                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where the app can go | WebView limited to `https://admin.corexlr.com`; everything else opens outside the app; no plain HTTP                                                                                                 |
| Lost or stolen phone | Anyone on the team removes it from Settings on any device; its session ends and its push token is deleted at once                                                                                    |
| Person removed       | All their phones are removed with them (extends AUTH-07)                                                                                                                                             |
| Screen contents      | Screenshots and the recent-apps preview are blocked (decision A6), so admin data does not appear in the app switcher or in screenshots                                                               |
| Phone backups        | The app opts out of Android backups, so its sign-in cookie is never copied to another phone                                                                                                          |
| Release build        | WebView debugging off; code shrinking on; signed with the owner's key only                                                                                                                           |
| Secrets              | No secret is inside the APK. The Firebase server key lives only in the admin's Vercel settings. The Firebase app file (`google-services.json`) is not secret, but stays out of the public repository |
| Repository           | The repository is public, so CI only checks that the app builds; it does not publish APK files                                                                                                       |

## 7. Technology and new dependencies (decisions A1 and A9)

**Recommended: plain Kotlin, Android's own toolkit, instead of Capacitor.** The lock
screen, downloads, uploads and notifications all have to be native code anyway, and
Kotlin needs no JavaScript bridge. That means fewer third-party packages and a simpler
project for the owner to open in Android Studio. Capacitor would only pay off if an iPhone
version is wanted later.

| Dependency (Android app only)                                             | Why                                 | From              |
| ------------------------------------------------------------------------- | ----------------------------------- | ----------------- |
| Kotlin, Android Gradle Plugin, Gradle wrapper                             | Build the app                       | JetBrains, Google |
| AndroidX: core, appcompat, activity, webkit, biometric, core-splashscreen | WebView, face unlock, splash screen | Google            |
| Firebase Cloud Messaging (via the Firebase BoM)                           | Notifications                       | Google            |

No new packages in the admin website. If Capacitor is preferred instead, it adds
`@capacitor/core`, `cli`, `android` (9.2), `@capacitor/push-notifications` and `app`
(9.0), a biometric plugin (`@aparajita/capacitor-biometric-auth` 10.0), and some
Kotlin for the lock screen and downloads.

## 8. In the repository

```
apps/admin-android/            Android Studio project (Kotlin), not part of the pnpm build
  app/src/main/...             shell, lock, setup, shortcuts, downloads, push receiver
  app/src/test/...             JVM unit tests (lock timing, address rules, version check)
  README.md                    for developers
docs/admin-android.md          for the owner: build, sign, share, install, update
docs/mockup-admin-android/     these mock-ups
.github/workflows/admin-android.yml   build check and unit tests on changes to the app
```

- Package id **`com.corexlr.admin`**, app name **Corex Admin**, Android 9 or newer
  (decision A7).
- Version names follow `1.0.0`; the app sends its version so the admin can ask for an
  update (S12).

## 9. Build blocks

One block at a time, each planned, built, tested and reported before the next, as with A1
to A6.

| Block                         | Build                                                                                                                                                                                                                                        | Done when                                                                                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 Server groundwork**      | Migration 0012, `/api/app/*` routes, Settings section (S08), Team phones, activity log entries, lowest version setting, phone session rule if A2 is B                                                                                        | Database tests (access rules, removal ends sessions and tokens, phone limits); unit tests; e2e of the new Settings section at 360/390/768/1440 px with axe; CI green |
| **M2 Android shell**          | Kotlin project; WebView limited to the admin; outside links; back button; downloads and uploads; splash and icon; shortcuts (S01); no-connection (S11) and update (S12) screens; setup (S06) and phone registration; screenshot blocking; CI | CI builds the app and runs its unit tests; owner installs a first build on one phone and signs in; downloads and uploads work                                        |
| **M3 App lock**               | Lock overlay (S02), Android unlock sheet (S03), lock-after, no-screen-lock screen (S13), tap-to-open routing through the lock                                                                                                                | Unit tests for lock timing; checklist passes on two different phones (face, fingerprint, PIN fallback, returning after the lock time, lost-phone removal)            |
| **M4 Notifications**          | Firebase sender, four kinds, choices, channels, private lock-screen display, tap routing, token clean-up, website lead call                                                                                                                  | Unit tests (message text has no client names or amounts, private visibility, sender is skipped); each kind arrives on the owner's phone and opens the right page     |
| **M5 Hardening and handover** | Security review of app and routes, `docs/admin-android.md`, `SPEC-ADMIN.md` addendum, audit `docs/audits/admin-android.md`, `PROGRESS.md`                                                                                                    | Review findings fixed or accepted by the owner; the five phones installed and set up                                                                                 |

What I can and cannot test from here: the server side fully (database, unit and browser
tests). The Android app builds and its unit tests run in CI. Face unlock and notification
delivery need real phones, so those checks are a short checklist for the owner.

## 9a. What block M5 will do

After the owner has run the checklist on one phone:

1. **Fix what the checklist finds.**
2. **A reliable schedule.** GitHub ran the 10-minute status check about every 6.5 hours in
   the last month, and the 07:00 check at varying times. Alerts can be hours late until
   this moves elsewhere. Recommended: Supabase's own scheduler, which is free.
3. **Security review** of the app and its routes. Already noted: an admin could make their
   own computer session last as long as a phone's by sending the app's setup request by
   hand. It would show as a phone in Settings and in the activity log.
4. **Final documents:** an addendum to `SPEC-ADMIN.md` and the audit
   `docs/audits/admin-android.md`.
5. **The team's phones:** installed, set up and checked.

## 10. What the owner does

| When       | Step                                                                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Before M2  | Install Android Studio (free) on a computer                                                                                                                                                                                    |
| M2         | Create the signing key in Android Studio and save the key file and both passwords in the password manager. If the key is lost, everyone must uninstall and reinstall                                                           |
| Before M4  | Create a free Firebase project, add an Android app with id `com.corexlr.admin`, download `google-services.json` into the project folder (step by step in the guide), and add the server key to Vercel as `FCM_SERVICE_ACCOUNT` |
| M4         | Add `LEAD_NOTIFY_SECRET` to the website and admin Vercel projects, and `LEAD_NOTIFY_URL` to the website                                                                                                                        |
| Each build | Build the signed APK in Android Studio (guide), send it to the team, and run the checklist                                                                                                                                     |

## 11. Decisions for the owner

| #   | Decision                                               | Recommendation                                                                                        |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| A1  | Technology                                             | Plain Kotlin (Section 7). Capacitor only if an iPhone version is planned                              |
| A2  | How long a phone stays signed in (sign-in rule change) | B: phone sessions, 7 days unused or 30 days at most, after a full sign-in with the authenticator code |
| A3  | Can the app lock be turned off?                        | No, always on                                                                                         |
| A4  | Client names or amounts in notification text           | No (they pass through Google)                                                                         |
| A5  | Kinds and defaults                                     | Leads, payments and systems on; daily summary off                                                     |
| A6  | Block screenshots in the app                           | Yes                                                                                                   |
| A7  | Package id, name, oldest Android                       | `com.corexlr.admin`, "Corex Admin", Android 9 or newer (check the team's phones)                      |
| A8  | Where the APK is built                                 | The owner's computer in Android Studio (as decided); CI only checks the build                         |
| A9  | New dependencies                                       | Approve the list in Section 7                                                                         |
| A10 | Lock-after choices and default                         | Immediately, 1, 5 or 15 minutes; default 1 minute                                                     |

## 12. Not in this release

iPhone; Google Play; offline viewing or editing; notification buttons (reply, mark done);
notifications for other events (support tickets, new clients, invoices sent); widgets and
watches; automatic app updates (the APK is re-shared when the shell itself changes, which
should be rare); camera features beyond choosing or taking a photo for an upload.
