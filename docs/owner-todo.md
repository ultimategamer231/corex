# Your to-do list

What only you can do, in order. Claude updates this list at the end of every block. A box is
ticked only when you confirm it or Claude has checked it. Last updated: 23 December 2026,
with the School demo built and audited.

## Now: the School demo upgrade

**Goal:** someone who clicks "Try the demo" is inside within two clicks, is shown around, and
sees a full school from Kindergarten to Grade 12. The full list is in `docs/school-upgrade.md`.

**Where we stand:** everything in the plan is built, tested and checked for security. The
audit found two important problems and both are fixed (`docs/audits/school-upgrade.md`). You asked Claude to carry on without waiting, so it goes live now.

- [x] **You:** approve the plan, `docs/school-upgrade-plan.md`
- [x] **Claude:** build blocks S1 to S9, the security audit included

**Final stage (you), in this order:**

- [x] Approve the merge into `main` (your "auto pilot" message, 23 December 2026)
- [ ] Look at the screenshots Claude sent, or the live demo, and say what to change
- [ ] Read `docs/decisions.md`: what Claude decided for you. Start with the seven major ones
- [ ] Only if Claude asks: raise the sign-in limit of the demo project in Supabase
- [ ] Try each role on a computer and a phone, with the checklist below
- [ ] Show it to one or two schools and tell Claude what confused them
- [ ] Say it is finished, or what to fix

### Checklist: trying the School demo

Open corexlr.com, press **Try a live demo**, choose School. Tick what works and tell Claude what
does not, or what confused you. What you change is cleared every night.

- [ ] **Getting in:** two clicks from the website to a dashboard; the tour starts by itself and
      can be skipped; the role switcher at the top changes to another person.
- [ ] **Registrar:** admit a new student with two guardians; find the student in the list; print
      the ID card.
- [ ] **Teacher:** take attendance with **Mark all present**; open the grade sheet that was sent
      back, correct a grade and submit it.
- [ ] **Principal:** approve one grade sheet, send another back with a reason; write a remark.
- [ ] **Finance Admin:** record a mobile money payment and see that the balance does not change;
      confirm it and open the receipt; reject another one with a reason.
- [ ] **Parent:** switch between the children; see grades, fees and the report card.
- [ ] **Student:** see only your own grades, attendance and timetable.
- [ ] **Admin:** open **Activity** and find the payment you confirmed; open **Reports** and
      download one; open the WhatsApp message on a student (a preview only).
- [ ] **On a phone:** repeat the Teacher and Parent steps.

## Corex Business Hub (branch `claude/business-hub`)

Free tools, guides and two paid files at corexlr.com/hub. The plan is
`docs/business-hub-plan.md`. Nothing is built or live yet.

- [x] Look and content chosen, and the address corexlr.com/hub (24 December 2026)
- [ ] **Approve the updated mock-up and the plan**
- [ ] Confirm two things in the plan: the cashbook costs $9, and buyers have 7 days to report a
      broken or wrong file
- [ ] Say yes to a private GitHub repository for the paid files. This repository is public
- [ ] Before launch: working hours, reply time, delivery time, mobile money number, and the names
      of the author and the reviewer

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

- [ ] **Client logos, student photos and Excel import** are promised on the website but do not
      exist yet. Logos are set aside (your choice, 23 December 2026).
- [ ] **Delete the unused Cloudflare API token** made while testing analytics (Cloudflare,
      **My Profile**, **API Tokens**). Keep the one the admin uses.
- [ ] **Send `BUSINESS.md`** or confirm the prices on the website, which still come from the
      first mock-up.
- [ ] **Decide on Vercel Pro** before promoting the demos widely.
- [ ] **Say yes to moving the status and daily checks** to Supabase's free scheduler in block
      M5. GitHub runs them hours late, so "system down" alerts arrive late too.
- [ ] **Say whether grade weights should be locked** once grades are published. Today a
      technically skilled Registrar or Admin could still change them; it would be recorded
      (`docs/audits/school-upgrade.md`, Known limits).
- [ ] **Decide on a "Project" line on invoices** (a small database change).

## Done

- [x] School demo: comparison, decisions, mock-ups and the four choices (23 December 2026)
- [x] New Corex demo names approved for `main` (23 December 2026)
- [x] Clean-up block merged into `main` and the live demos reset (23 December 2026)
- [x] Confirmed the payment terms: 70% and 30% (23 December 2026)
- [x] Approved the Android app plan and mock-ups (22 December 2026)
- [x] Blocks M1, M2, M3 and M4 merged into `main` (22 December 2026)
