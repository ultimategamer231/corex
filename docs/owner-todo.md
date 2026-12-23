# Your to-do list

What only you can do, in order. Claude updates this list at the end of every block. A box is
ticked only when you confirm it or Claude has checked it. Last updated: 23 December 2026,
after the demo names.

## Decide now

- [ ] **Choose the first feature.** The website already promises client logos, student
      photos, Excel import and School exports, and none of them exist yet. Client logos are
      set aside for now (owner, 23 December 2026).
- [ ] **Name the design skills to install**, or skip this. The documents mention that design
      skills were used, but never which ones.

## Android app, when you have time

Nothing breaks while this waits. When you are ready, start at step 1. After step 7, tell
Claude "I did the checklist", with what worked and what did not.

### Get the app onto your phone

- [ ] **1. Update the live database.** In GitHub: **Actions**, **Website database**, **Run
      workflow**. It should finish green. (It also runs by itself on Mondays and Thursdays, so
      it may be done already; running it again does no harm.) Without it, **Set up this
      phone** fails and Settings shows no phones.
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
- [ ] **Say yes to moving the status and daily checks** to Supabase's free scheduler in block
      M5. GitHub runs them hours late, so "system down" alerts arrive late too.
- [ ] **Decide on a "Project" line on invoices** (a small database change).

## Done

- [x] Clean-up block merged into `main` and the live demos reset (23 December 2026)
- [x] Confirmed the payment terms: 70% and 30% (23 December 2026)
- [x] Approved the Android app plan and mock-ups (22 December 2026)
- [x] Blocks M1, M2, M3 and M4 merged into `main` (22 December 2026)
