# Your to-do list

What only you can do, in order. Claude updates this list at the end of every block. A box is
ticked only when you confirm it or Claude has checked it. Last updated: 22 December 2026,
after block M3 (app lock).

## Do now: get the app onto your phone

- [ ] **1. Add the phone tables to the live database.** In GitHub: **Actions**, **Website
      database**, **Run workflow**. (It also runs by itself on Mondays and Thursdays.) It
      should finish green. Without this, **Set up this phone** fails in the app.
- [ ] **2. Check the team's phones** (about 5). Each needs Android 9 or newer and a PIN,
      pattern or password. Look in **Settings, About phone, Android version**.
- [ ] **3. Install Android Studio** on your computer: `docs/admin-android.md`, step 1.
- [ ] **4. Create the signing key** and save the file and its passwords in your password
      manager: step 2. If it is lost, everyone has to uninstall and install again.
- [ ] **5. Build the APK and install it on your own phone**: steps 3 and 4.
- [ ] **6. Run the checklist** in step 6 and tell Claude what did not work. Check face
      unlock in particular: some phones do not let apps use it and offer the fingerprint or
      PIN instead.

Wait with sending it to the rest of the team until block M4 is done, so they install once.

## Before block M4 (notifications)

- [ ] **7. Create a free Firebase project** at <https://console.firebase.google.com> with
      your Corex Google account, for example `corex-admin`. Google Analytics is not needed.
      Android apps can receive notifications only through Firebase.
- [ ] **8. Add an Android app** to it with the package name `com.corexlr.admin`, and
      download `google-services.json`. Keep the file; the guide for block M4 says where it
      goes. Never send the Firebase **server key** in a chat.

Claude can build block M4 before 7 and 8 are done, but notifications cannot arrive on a
phone without them.

## From earlier work, no hurry

- [ ] **Delete the unused Cloudflare API token** made while testing analytics (Cloudflare,
      **My Profile**, **API Tokens**). Keep the one the admin uses.
- [ ] **Send `BUSINESS.md`** or confirm the prices on the website, which still come from the
      first mock-up.
- [ ] **Decide on Vercel Pro** before promoting the demos widely.
- [ ] **Decide on a "Project" line on invoices** (a small database change).

## Done

- [x] Approved the Android app plan and mock-ups (22 December 2026)
- [x] Blocks M1 and M2 merged into `main`; the server side is live (checked by Claude, 22
      December 2026)
