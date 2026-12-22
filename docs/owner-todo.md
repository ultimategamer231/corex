# Your to-do list

What only you can do, in order. Claude updates this list at the end of every block. A box is
ticked only when you confirm it or Claude has checked it. Last updated: 22 December 2026,
after block M4 (notifications).

## Do now: get the app onto your phone

- [ ] **1. Update the live database.** In GitHub: **Actions**, **Website database**, **Run
      workflow**, after block M4 is merged. (It also runs by itself on Mondays and
      Thursdays.) It should finish green. Without this, **Set up this phone** fails and
      Settings shows no phones.
- [ ] **2. Check the team's phones** (about 5). Each needs Android 9 or newer and a PIN,
      pattern or password. Look in **Settings, About phone, Android version**.
- [ ] **3. Install Android Studio** on your computer: `docs/admin-android.md`, step 1.
- [ ] **4. Connect notifications**: step 1a. Create the free Firebase project, put
      `google-services.json` in the app's folder, and add three settings in Vercel
      (`FCM_SERVICE_ACCOUNT`, `LEAD_NOTIFY_SECRET`, `LEAD_NOTIFY_URL`). Do this before
      building, or the app gets no notifications.
- [ ] **5. Create the signing key** and save the file and its passwords in your password
      manager: step 2. If it is lost, everyone has to uninstall and install again.
- [ ] **6. Build the APK and install it on your own phone**: steps 3 and 4.
- [ ] **7. Run the checklist** in step 6 and tell Claude what did not work: the app itself,
      the app lock (is your face offered?) and notifications (does the test arrive?).
- [ ] **8. Then send the APK to the rest of the team**, once your phone passes.

## From earlier work, no hurry

- [ ] **Delete the unused Cloudflare API token** made while testing analytics (Cloudflare,
      **My Profile**, **API Tokens**). Keep the one the admin uses.
- [ ] **Send `BUSINESS.md`** or confirm the prices on the website, which still come from the
      first mock-up.
- [ ] **Decide on Vercel Pro** before promoting the demos widely.
- [ ] **Decide on a "Project" line on invoices** (a small database change).

## Done

- [x] Approved the Android app plan and mock-ups (22 December 2026)
- [x] Blocks M1, M2 and M3 merged into `main`; the server side of M1 is live (checked by
      Claude, 22 December 2026)
