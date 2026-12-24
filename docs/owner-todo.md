# Your to-do list

Only the things that need you. Claude updates this list after every block of work.

**Last updated:** 24 December 2026

## At a glance

| Part                     | When               | Status        |
| ------------------------ | ------------------ | ------------- |
| 1. Check the School demo | Now                | Ready for you |
| 2. Android app           | When you have time | Ready for you |
| 3. Small things          | No hurry           | Ready for you |
| 4. Corex Loyalty         | After part 1       | Ready for you |
| 5. Corex Church          | With part 4        | Ready for you |
| 6. Hospital & Clinic     | After parts 1 to 5 | Ready soon    |
| 7. Business Hub          | Before its launch  | Being built   |

The new School demo, and the website pages for Loyalty and Church, went live on 24 December. The sample data for all six demos is in place.

---

## 1. Check the School demo

It is live since 24 December.

- [ ] **Try each role**, with the checklist below
- [ ] **Read the major decisions** in [decisions.md](decisions.md)
- [ ] **Show the demo to one or two schools** and tell Claude what confused them
- [ ] **Tell Claude** it is finished, or what to change

Claude may also ask you to raise the demo's sign-in limit in Supabase. Skip this unless it asks.

### Checklist for each role

Go to corexlr.com, press **Try a live demo** and choose School. What you change there is cleared every night.

**Getting in**

- [ ] You reach a dashboard in two clicks
- [ ] The tour starts by itself, and you can skip it
- [ ] The role switcher at the top changes to another person

**Registrar**

- [ ] Admit a new student with two guardians
- [ ] Find that student in the list
- [ ] Print the ID card

**Teacher**

- [ ] Take attendance with **Mark all present**
- [ ] Open the grade sheet that was sent back, correct a grade and submit it

**Principal**

- [ ] Approve one grade sheet
- [ ] Send another one back with a reason
- [ ] Write a remark

**Finance Admin**

- [ ] Record a mobile money payment: the balance does not change yet
- [ ] Confirm the payment and open the receipt
- [ ] Reject another payment with a reason

**Parent**

- [ ] Switch between the children
- [ ] See grades, fees and the report card

**Student**

- [ ] See only your own grades, attendance and timetable

**Admin**

- [ ] Open **Activity** and find the payment you confirmed
- [ ] Open **Reports** and download one
- [ ] Open the WhatsApp message on a student (a preview only)

**On a phone**

- [ ] Repeat the Teacher steps
- [ ] Repeat the Parent steps

---

## 2. Android app

Nothing breaks while this waits. Do the steps in order. The full guide is [admin-android.md](admin-android.md).

### Prepare

- [ ] **Step 1. Update the live database**
  - In GitHub, open **Actions**, then **Website database**, then **Run workflow**. It should finish green.
  - It also runs by itself on Mondays and Thursdays. Running it again does no harm.
  - Without it, **Set up this phone** fails.
- [ ] **Step 2. Check the team's phones** (about 5)
  - Each needs Android 9 or newer, and a PIN, pattern or password.
  - Find the version in **Settings**, then **About phone**.
- [ ] **Step 3. Install Android Studio** on your computer
  - Guide: step 1.

### Build

- [ ] **Step 4. Connect notifications**, before you build the app
  - Guide: step 1a.
  - Create the free Firebase project.
  - Put `google-services.json` in the app's folder.
  - Add three settings in Vercel: `FCM_SERVICE_ACCOUNT`, `LEAD_NOTIFY_SECRET` and `LEAD_NOTIFY_URL`.
- [ ] **Step 5. Create the signing key**
  - Guide: step 2.
  - Save the file and its passwords in your password manager. If they are lost, everyone has to uninstall and install again.
- [ ] **Step 6. Build the app and install it on your own phone**
  - Guide: steps 3 and 4.

### Test and share

- [ ] **Step 7. Run the checklist on your phone**
  - Guide: step 6.
  - Tell Claude "I did the checklist", with what worked and what did not.
- [ ] **Step 8. Send the app to the rest of the team**, once your phone passes

---

## 3. Small things

**To do**

- [ ] **Delete the unused Cloudflare API token** from the analytics test
  - In Cloudflare: **My Profile**, then **API Tokens**. Keep the one the admin uses.
- [ ] **Confirm the website prices**, or send `BUSINESS.md`
  - The prices still come from the first mock-up.

**To decide**

- [ ] **Vercel Pro:** pay for it before you promote the demos widely?
- [ ] **Invoices:** add a "Project" line? It is a small change.
- [ ] **Client logos:** the website promises them, but they do not exist yet. You set this aside on 23 December.

---

## 4. Corex Loyalty

The new product for restaurants. Details: [loyalty.md](loyalty.md).

Everything is built, tested and checked for security ([audit report](audits/loyalty.md)). What is left is putting the demo online, about 20 minutes. **You can start now.**

### Put the demo online

- [ ] **Step 1. Let the app reach its data**
  - In Supabase, open the **demo** project, then **Project Settings**, then **Data API**.
  - Under **Exposed schemas** add `demo_loyalty` and save.
- [ ] **Step 2. Create the project in Vercel**
  - **Add New**, then **Project**, then import `corex` again.
  - Name: `corex-demo-loyalty`. Root Directory: `apps/loyalty`.
- [ ] **Step 3. Add its settings**, before you press **Deploy**
  - Copy these four from `corex-demo-finance`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_ROOT_DOMAIN`.
  - Also copy `DEMO_VISITS_URL` and `DEMO_VISITS_SECRET` if they are there.
  - Vercel hides secret values. The Supabase ones are also in Supabase, under **API Keys**.
  - Add `DEMO_MODE` with the value `true`.
  - Add `NEXT_PUBLIC_DB_SCHEMA` with the value `demo_loyalty`.
  - Add `NEXT_PUBLIC_STORAGE_BUCKET` with the value `demo_loyalty`.
  - Add `APP_URL` with the value `https://demo-loyalty.corexlr.com`. The QR codes use it.
- [ ] **Step 4. Give it its address**
  - In Vercel: the project, **Settings**, **Domains**, add `demo-loyalty.corexlr.com`.
  - In Cloudflare: add a **CNAME** named `demo-loyalty` to the address Vercel shows, with a grey cloud.
- [ ] **Step 5. Allow its address for sign-in**
  - In Supabase, the demo project: **Authentication**, **URL Configuration**, **Redirect URLs**.
  - Add `https://demo-loyalty.corexlr.com/**`.
- [ ] **Step 6. Tell Claude it is online**
  - Claude checks it and changes the website's buttons to **Try the demo**.

### Try it with two phones

- [ ] Open presenter mode on a computer and scan the QR code with your phone
- [ ] Sign in as **Waiter** on a second phone and scan the guest's code
- [ ] The stamp appears on the first phone by itself
- [ ] Press **Next visit**, add another stamp and use the 50% reward
- [ ] Ask the menu assistant a question
- [ ] Open the **Owner** screens: guests, messages, stamp card

### For the first real client

- [ ] **Live AI for the menu:** create a key for that client in the Anthropic console, with a spending limit. This costs money, so only when a client asks.
- [ ] **SMS:** the client opens their own account with a provider. WhatsApp works without it.

---

## 5. Corex Church

The new product for churches. Details: [church.md](church.md).

Everything is built, tested and checked for security ([audit report](audits/church.md)). What is left is putting the demo online, about 20 minutes. It is the same work as for Loyalty, so do both on one day. **You can start now.**

### Put the demo online

- [ ] **Step 1. Let the app reach its data**
  - In Supabase, the demo project: **Project Settings**, **Data API**, **Exposed schemas**.
  - Add `demo_church` and save.
- [ ] **Step 2. Create the project in Vercel**
  - **Add New**, **Project**, and choose the `corex` repository.
  - Name: `corex-demo-church`
  - Root Directory: `apps/church`
- [ ] **Step 3. Add its settings**, before you press **Deploy**
  - Copy these four from `corex-demo-finance`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_ROOT_DOMAIN`.
  - Also copy `DEMO_VISITS_URL` and `DEMO_VISITS_SECRET` if they are there.
  - Add `DEMO_MODE` with the value `true`.
  - Add `NEXT_PUBLIC_DB_SCHEMA` with the value `demo_church`.
  - Add `NEXT_PUBLIC_STORAGE_BUCKET` with the value `demo_church`.
  - Add `APP_URL` with the value `https://demo-church.corexlr.com`. The QR codes and links use it.
- [ ] **Step 4. Give it its address**
  - In Vercel: the project, **Settings**, **Domains**, add `demo-church.corexlr.com`.
  - In Cloudflare: add a **CNAME** named `demo-church` to the address Vercel shows, with a grey cloud.
- [ ] **Step 5. Allow its address for sign-in**
  - In Supabase, the demo project: **Authentication**, **URL Configuration**, **Redirect URLs**.
  - Add `https://demo-church.corexlr.com/**`.
- [ ] **Step 6. Tell Claude it is online**
  - Claude checks it and changes the website's buttons to **Try the demo**.

### Try it with two phones

- [ ] Open **Member** on your phone: the card with the QR code, giving, pledges, events
- [ ] Sign in as **Usher** on a second phone and scan that code at the door
- [ ] Turn the usher's internet off, check somebody in, turn it on again: the check-in is saved
- [ ] On the member's page, write down a mobile money payment
- [ ] Sign in as **Treasurer** and check that payment: only then does it count
- [ ] Look around as **Head pastor**, **Secretary** and **Department head**
- [ ] Open the Bible page and search a word

### Read these three decisions

- [ ] [M-17, M-18 and M-19](decisions.md#corex-church): who sees giving, how the two counts work, and how a member's giving is opened

### For the first real client

- [ ] **Receipt photos** need a private storage place for that client. Claude's setup command makes it.
- [ ] **SMS:** the church opens its own account with a provider. WhatsApp works without it.

---

## 6. Hospital & Clinic Management

The clinic demo grew into a hospital: lab, wards, pharmacy, online booking, treatment plans. Built on its own branch, tested and checked for security ([audit report](audits/hospital.md)). It waits until the other updates are live. **Start when Claude says it is live.** You do not have to run any SQL or change a setting.

### Try it

- [ ] **Patient** on your phone: book a visit
- [ ] **Receptionist:** find that booking, register the patient, print the patient card
- [ ] Scan that card with a phone's camera at the front desk
- [ ] **Doctor:** open the visit, ask for a lab test, write a prescription, ask for a bed
- [ ] **Lab:** send the result. **Pharmacist:** give out the medicine
- [ ] **Nurse:** give the patient a bed and tick a medicine
- [ ] **Cashier:** take the payment, part cash and part mobile money, and ask for a refund
- [ ] **Admin:** approve the refund, look at the dashboard and at Staff activity

### Decide

- [ ] **Set the prices of the features.** Which are in the basic price, and what does each extra cost? Until then the website says "In your quote".
- [ ] [M-22 to M-26](decisions.md): the big decisions Claude made for the hospital

### Small things

- [ ] In Corex Admin, **Price list**: rename "Clinic Management" to "Hospital & Clinic Management"

### For the first real client

- [ ] **Agree which features they buy.** Claude switches them on with one command.
- [ ] **SMS reminders:** the hospital opens its own account with a provider. WhatsApp works without it.

---

## 7. Corex Business Hub

Free tools and guides at corexlr.com/hub, and one paid file. Built on its own branch, not live yet. The plan: [business-hub-plan.md](business-hub-plan.md).

### Tell Claude

- [ ] **Working hours,** and how fast you answer WhatsApp and email. The website cannot be released without them
- [ ] **How fast you send a paid file** after the money arrives. The release needs this too
- [ ] **The name of the author** and **the name of the reviewer** to show on the guides. The website cannot be released without them

### After the release

- [ ] **Upload the three workbooks** in Admin, Business Hub. The texts and pictures are in the zip from the chat, file `what-to-type-in-admin.md`

### Read and approve

- [ ] **The three guides,** together with somebody who knows susu and an accountant. Check the part about the Central Bank of Liberia with care
- [ ] **The new parts of the Terms and the Privacy policy**
- [ ] **The three workbooks,** opened in Microsoft Excel on a computer. Claude checked them with another program
- [ ] **The decisions HUB-1 to HUB-29** in [decisions.md](decisions.md)
- [ ] **How to publish and sell a file,** in section 7b of [admin-guide.md](admin-guide.md)

---

## Done

**24 December 2026**

- [x] Business Hub: mock-up and plan approved, the cashbook costs $9, buyers have 7 days to report a broken or wrong file
- [x] Business Hub: files are managed in Corex Admin, no private repository

**23 December 2026**

- [x] Corex Church: mock-ups and prices approved
- [x] Corex Loyalty: mock-ups, price and the demo's name approved
- [x] School demo: comparison, decisions, mock-ups and plan approved
- [x] School upgrade: merge into `main` approved
- [x] New Corex demo names approved
- [x] Clean-up block merged and the live demos reset
- [x] Payment terms confirmed: 70% and 30%
- [x] Autopilot: Claude decides and keeps the list in [decisions.md](decisions.md)

**22 December 2026**

- [x] Android app: plan and mock-ups approved
- [x] Android app: blocks M1 to M4 merged into `main`
