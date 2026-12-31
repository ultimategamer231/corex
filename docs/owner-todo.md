# Your to-do list

Only the things that need you. Claude updates this list after every block of work.

**Last updated:** 30 December 2026

## At a glance

| Part                      | When                                     | Status         |
| ------------------------- | ---------------------------------------- | -------------- |
| 1. Check the School demo  | Now                                      | Ready for you  |
| 2. Android app            | When you have time                       | Ready for you  |
| 3. Small things           | No hurry                                 | Ready for you  |
| 4. Corex Loyalty          | After part 1                             | Ready for you  |
| 5. Corex Church           | With part 4                              | Ready for you  |
| 6. Hospital & Clinic      | After part 1                             | Ready for you  |
| 7. Business Hub           | When you have time                       | Ready for you  |
| 8. Hotel & Guesthouse     | Online. Try it and show it to two owners | Ready for you  |
| 9. Monthly billing        | Today                                    | Ready for you  |
| 10. New designs and rules | Today                                    | Ready for you  |
| 11. The review session    | Now: Hotel and Tools are finished        | Ready for you  |
| 12. Corex Tools           | Online. Try it yourself, 15 minutes      | Ready for you  |
| 13. Susu & Savings        | Waits until the point of sale is shown   | On hold        |
| 14. Point of sale         | First now, for a client's demo           | Ready for you  |
| 15. New Finance system    | Releases 1 to 3 are ready to be checked  | You and Claude |

All seven demos are live: College, School, Hospital & Clinic, Finance, Loyalty, Church and, since 29 December, Hotel.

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

- [x] **Step 1. Update the live database** (done by Claude on 24 December)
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

**The demo is online** at [demo-loyalty.corexlr.com](https://demo-loyalty.corexlr.com) since 24 December, and the website's buttons open it. What is left is trying it yourself.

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

**The demo is online** at [demo-church.corexlr.com](https://demo-church.corexlr.com) since 24 December, and the website's buttons open it. What is left is trying it yourself.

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

The clinic demo grew into a hospital: lab, wards, pharmacy, online booking, treatment plans. Tested and checked for security ([audit report](audits/hospital.md)). It is live since 24 December: on corexlr.com press **Try a live demo** and choose the hospital. You do not have to run any SQL or change a setting.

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

Free tools and guides at corexlr.com/hub, and one paid file. Live since 24 December ([audit report](audits/business-hub.md)). The plan: [business-hub-plan.md](business-hub-plan.md).

### When you have time

The website works without these. Until you do them, the guides are online but no Excel file is.

Claude checked the three workbooks: every formula gives the right answer. The checked zip is in the chat.

- [ ] **Open each workbook once in Microsoft Excel** before you publish it. Claude has no Excel, so these four things need you:
  - It opens without a message about repairing the file.
  - On **Start Here**, links 1 to 4 each select the example boxes.
  - The lists in the cream boxes open.
  - Print preview shows a few pages, not dozens. Look at Payments, Contributions and Cashbook.
- [ ] **Add the three tools** in Admin, Business Hub. The texts are in the zip, file `what-to-type-in-admin.md`. The steps are in section 7b of [admin-guide.md](admin-guide.md)
- [ ] **Order the cashbook once with your own number,** to see what a buyer sees

### Read and approve

- [ ] **The decisions HUB-1 to HUB-32** in [decisions.md](decisions.md)
- [ ] **How to publish and sell a file,** in section 7b of [admin-guide.md](admin-guide.md)

---

## 8. Hotel & Guesthouse Management

A new product, built by a second Claude session on its own branch. It never merges: the finished branch is checked and merged from here.

- [x] Hotel first, then the susu system, then the shop system
- [x] The session is started and makes the mock-ups
- [x] You approved the mock-up and the plan
- [x] The prices approved
- [x] The session is finished, its work is checked and released on 25 December

Prices and smaller decisions are in [decisions.md](decisions.md#hotel). Read first: the money rules (HOTEL-11, 15 to 23) and what happens without internet (HOTEL-24 to 33).

### The demo is online

- [x] You put it online, and Claude checked it on 29 December: demo-hotel.corexlr.com opens, one click signs in, and the booking page shows rooms and prices. The website's buttons now say **Try the demo**, and Corex Admin watches the address

### Try it

- [ ] Sign in to the demo as the front desk: check a guest in, take a payment, check the guest out
- [ ] On your phone, open the booking page and book a room as a guest
- [ ] **Show it to two hotel or guesthouse owners.** Ask what is missing on their busiest day
- [ ] On a real computer: choose it as front desk computer, switch the internet off, and work for ten minutes
- [ ] Print a bill and a receipt on paper
- [ ] Ask an accountant about tax on food and halls

### For the first real client

- [ ] Decide with them: the features, the people, the rooms and prices, when the day closes
- [ ] SMS only if they want it: an account with an SMS company, paid by the client

---

## 9. Monthly billing

Built with the rules you approved on 25 December. It is live since 25 December, together with the new rule in part 10. Corex Admin now makes monthly and maintenance invoices by itself. How it works: section 7 of [admin-guide.md](admin-guide.md).

- [x] The plan and its five rules approved
- [ ] **Add the monthly prices** in Admin, **Settings**, **Price list**: Loyalty $45 and setup $150, Church $70 and setup $200, extra branch $20. For the hotel also the others: first year $1,100, renewal $350, Handover $2,500, monthly $75 and setup $150
- [ ] [M-27](decisions.md#m-27-time-a-system-is-paused-is-not-billed-by-the-month): a paused client does not pay for the paused time

---

## 10. New designs and rules

### Done by you

- [x] **When a subscription ends:** notices at 30, 7 and 1 day, then 30 days to look and export, then closed
- [x] **Tables:** C, the dark heading
- [x] **Openers:** Letters rise, Straight to work and Circuit connects, on phones
- [x] **Corex Tools:** with and without an account; without one there is a watermark

### Now that it is live

- [ ] **For each client on the Managed plan:** copy the **System number** from their page in Admin and add it in Vercel as `COREX_SYSTEM_ID`, then redeploy. Without it their system cannot close by itself. Step by step: "Connect each client's system" in section 7 of [admin-guide.md](admin-guide.md)
- [ ] **Tell your clients about the new rule** before their next renewal. Those who already signed keep their old 30 days until then.
- [ ] **Your contracts:** change the part about late payment, and ask a lawyer to read it and the new Terms once
- [ ] **Open an app on your phone** and look at its opener: School, Hospital & Clinic and Admin
- [ ] Read [M-28 and M-29](decisions.md#the-end-of-a-subscription), two decisions about money and access

---

## 11. The review session

Another Claude Code session improves the website's words, SEO, speed and the security of all systems.

- [ ] **Open a new session** on the Corex repository and paste the text of `prompt-for-the-review-session.md` from the chat
- [ ] **Answer its questions,** then approve its four plans, all of it or single numbers
- [ ] **Say yes or no before each push.** Paste its last message here, and Claude checks and merges
- [ ] After big changes later, tell it: "Check the new changes"

---

## 12. Corex Tools

Free QR codes, invoices, CVs and PDF tools, checked and taken in on 26 December ([audit report](audits/tools.md)). The plan: [tools-plan.md](tools-plan.md).

- [x] Mock-up, the number of looks and the plan approved

### Try it on paper and in Word

- [ ] **Scan the 8 posters and a table card** from the PDF in the chat of the Tools session, with two phones, one of them cheap. Each must open corexlr.com
- [ ] **Print one page of table cards** and cut one out. Then tell Claude which look you like least
- [ ] **Print one invoice and one page with two receipts** from the files in that same chat. Check that everything is easy to read
- [ ] **Open the sample CV in Microsoft Word,** on a computer and on a phone. Claude could only test it with another program. Change a word, save it, and tell Claude if anything looks wrong

### Put it online

About 20 minutes. The live database is ready for it.

- [x] **Step 1. Create the project in Vercel** (seen on 29 December)
  - **Add New**, **Project**, and choose the `corex` repository.
  - Name: `corex-tools`
  - Root Directory: `apps/tools`
- [x] **Step 2. Add its settings** (checked on 30 December: the accounts work and the code is sent)
  - In Vercel: the project, **Settings**, **Environment Variables**, **Add**. Tick **Production**.
  - Copy and paste these four, exactly as they are:
    - `NEXT_PUBLIC_SITE_URL` = `https://tools.corexlr.com`
    - `NEXT_PUBLIC_ROOT_DOMAIN` = `corexlr.com`
    - `NEXT_PUBLIC_DB_SCHEMA` = `corex_web`
    - `EMAIL_FROM` = `Corex Tools <tools@corexlr.com>`
  - Three more. Vercel does not show a secret value again, so take the first two from Supabase: open the project of the **website** (not the demo project), then **Project Settings**. Turn on **Sensitive** for the last two, and never send them to anyone.
    - `NEXT_PUBLIC_SUPABASE_URL`: **Data API**, **Project URL**
    - `SUPABASE_SERVICE_ROLE_KEY`: **API Keys**, the **secret** key. Not the publishable one
    - `RESEND_API_KEY`: make a new key in Resend, only for sending. Name it `corex-tools`
  - Then **Deployments**, the three dots next to the newest one, **Redeploy**. Settings work only after that.
- [x] **Step 3. Give it its address**
  - In Vercel: the project, **Settings**, **Domains**, add `tools.corexlr.com`.
  - In Cloudflare: add a **CNAME** named `tools` to the address Vercel shows, with a grey cloud.
  - Supabase needs no address for Tools: it has a sign-in of its own, with a code by email
- [x] **Step 4. The links.** The website and the Business Hub show the tools

### When it is online

- [x] **Add one record in Cloudflare,** so that fewer emails land in Spam: type **TXT**, name `_dmarc`, content `v=DMARC1; p=none;` (seen on 30 December)
- [ ] **Send a link to a tool to yourself on WhatsApp** and look at the picture that comes with it
- [ ] **Try the account:** make one with your own email, look whether the code lands in the inbox or in Spam, and tell Claude
- [ ] **Read the privacy page** (tools.corexlr.com/privacy) once and say whether anything in it should be different
- [ ] **Try the PDF tools on a cheap phone:** put 10 photos in one PDF, and join two files. Tell Claude if the phone becomes slow or the page closes

---

## 13. Susu & Savings

The next new product, built by the session that made the hotel, on its own branch. Its work is checked and merged from here.

- [x] The session is started (29 December) and works on its mock-up
- [ ] **Ask the Central Bank of Liberia,** in writing: "Does a susu collector, or a savings club that lends to its own members, need a license or a registration? Does a company that only sells them the software need one?" It can be designed and built before the answer, but not sold
- [ ] **Show the mock-up to two susu collectors** before you approve it. Ask what goes wrong today when money is missing
- [ ] **Approve the mock-up,** then the plan and the prices

## 14. Point of sale

For supermarkets, shops and restaurants. It goes before Susu & Savings, because a client will see its demo. It is the first demo with a look of its own.

- [ ] **Fill in the three lines about the client** at the top of the prompt: kind of business, day of the demo, what they asked for
- [ ] **Paste the prompt** into the session that built the hotel, and attach the zip and the two pictures
- [ ] **Choose the look and approve the mock-up and the plan.** They come together
- [ ] **Approve the prices.** Nothing about a price goes online before that
- [ ] **Paste its handover here** when the first release is ready. Claude checks it, merges it and tells you how to put the demo online
- [ ] **Show the demo to the client** on a tablet

---

## 15. New Finance system

A complete accounting system that also works without internet, for clients in any country, in three packages: Basic, Business and NGO. Built by another session on the branch `claude/finance`, in four releases.

- [x] Features, packages and the way to close a month decided (29 December)
- [x] The mock-up, the plan, the name, the prices and the extra skills approved (30 December)
- [ ] **Paste the handover of release 1** into the session that merges. It checks the work and puts it online. The order matters: first the new pages, then **Demo reset**
- [ ] **Paste the handover of release 2** into the same session, after release 1 is online. It holds everything of release 1 too, so if release 1 was not merged yet, this one is enough
- [ ] **Paste the handover of release 3** into the same session, after release 2 is online. It holds releases 1 and 2 too
- [ ] **Paste the handover of release 4** into the same session, after release 3 is online. It holds all releases before it too
- [ ] **Look at release 2 in the demo, 15 minutes,** after it is online: sign in as Auditor, open **Who did what**, then as Owner **Settings, Your package** and press **Show Basic**
- [ ] **Look at release 3 in the demo, 20 minutes,** after it is online: as Owner open **Payment runs**, **Large expenses** and **Forecast**, as Accountant open **Payroll**, **Stock** and **What we own**
- [ ] **Look at release 4 in the demo, 15 minutes,** after it is online: as Owner open **Settings, Your package** and press **Show NGO**. Then open **Grants**, the grant "Young electricians" and **Report for the donor**
- [ ] **Read the new words for the website** in [finance-website.md](finance-website.md) and say yes or what to change. Nothing goes online before that
- [ ] **Add the three packages to the price list** in Corex Admin, **Settings**, **Price list**. The prices we agreed are in the chat, not in this file
- [ ] **For each client of Finance, set the package** when they buy: `pnpm finance:package --schema <name> --set basic`. Without it a client has Business
- [ ] **Say yes or no to the new name on the website.** The product calls itself Accounting & Finance Management. The website keeps today's name and prices until you say so
- [ ] **Find a Liberian accountant for one hour.** Question 2 comes first. Everything for that hour is in [finance-accountant-hour.md](finance-accountant-hour.md), and the version with pictures was sent in the chat
- [ ] **Before the first client files taxes with it:** let a licensed accountant in that country go through [finance-checklist.md](finance-checklist.md). It takes one hour
- [ ] **Emails for each new client of Finance:** four settings in Vercel: `RESEND_API_KEY` (a key you make in Resend), `EMAIL_FROM` (for example books@corexlr.com), `APP_URL` (the address of the client's system) and `CRON_SECRET` (any long random text). Without them everything works, but emails and reminders are not sent by themselves, and closed months are not checked every night. The demo needs none of them
- [ ] **When a client wants payment runs:** ask their bank or mobile money company for an example of the file it reads for many payments at once, and put the same columns under Settings, Payment runs. This comes with release 3
- [ ] **Totals from another Corex system,** only for a client who has two: one more setting, `DAY_TOTALS_SECRET` (any long random text, never on a demo)
- [ ] **Tell Claude when a client's bank or mobile money company offers a connection** that lets a system read the payments. Statements from a file work already. Only then one more setting is needed, `BANK_KEYS_SECRET`, never on a demo
- [ ] **Decide about the Owner rule in the other products.** In Finance only an Owner can now make or stop an Owner. In School, Hospital, Hotel, Church and Loyalty an Admin still can. See FINANCE-93 in decisions.md
- [ ] **Try the fingerprint on a real Android phone and a real iPhone,** when release 2 is online. A test here can only use a pretend one
- [ ] **Ask the tax authority two things.** First: does VAT begin on 1 January 2027 or on 1 July 2027? Sources differ, and clients see this doubt in the product. Second: who must use electronic invoices or a device, from when, and what does a device give back?
- [ ] **Let the accountant confirm the taxes on salaries of Liberia** before a client pays salaries with them: the steps of the income tax, 4% and 6% for social security, the last days, and what happens when somebody starts in June, gets a bonus or leaves. The questions are in [finance-accountant-hour.md](finance-accountant-hour.md), number 8. This comes with release 3
- [ ] **Let the accountant confirm the tax kept back from suppliers in Liberia.** The figures come from one public source, and no last day was found. Question 11 in [finance-accountant-hour.md](finance-accountant-hour.md). This comes with release 3
- [ ] **For each client of Finance, ask the Owner for the limit of a large expense.** There is none at the start: Settings, Large expenses. This comes with release 3
- [ ] **For each client of Finance with branches or hours:** let the Owner add the branches under Settings, and say on the page of each employee who signs in as whom. Without that, staff cannot write down hours. This comes with release 3
- [ ] **For each client of Finance that sells goods:** let them count everything on one day and write it down as "There before we counted". Their accountant says where these goods stand in the books now. This comes with release 3
- [ ] **For each client of Finance with vehicles, machines or loans:** ask their accountant how many years each thing is used, and take the plan of the bank to compare it with the plan in the system. This comes with release 3
- [ ] **For each NGO that buys Finance,** let their accountant say three things: does a grant count as income when it is spent or when the money comes, which donor wants which exchange rate, and is equipment for a project a cost at once. The system starts with "when it is spent" and "a cost at once". This comes with release 4
- [ ] **Ask your bank and mobile money company** for a description of their file for many payments at once. Needed for release 3

---

## Done

**29 December 2026**

- [x] The Hotel demo is online: demo-hotel.corexlr.com

**26 December 2026**

- [x] Release of Corex Tools, and the hotel demo repaired so that its nightly rebuild works on every day

**25 December 2026**

- [x] Monthly billing: the plan and its five rules approved
- [x] The end of a subscription, tables, openers and Corex Tools decided
- [x] Release of monthly billing, the end of a subscription, the dark tables and the openers

**24 December 2026**

- [x] Business Hub: mock-up and plan approved, the cashbook costs $9, buyers have 7 days to report a broken or wrong file
- [x] Business Hub: files are managed in Corex Admin, no private repository
- [x] Business Hub: guides, Terms and Privacy policy approved, and its release
- [x] Business Hub: office hours, answers typically within 1 hour, paid files within 3 hours, names on the guides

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
