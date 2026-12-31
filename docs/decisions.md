# Decisions Claude made for you

**29 major** and **257 minor** decisions, from the School demo work, the release that followed it, Corex Loyalty, Corex Church, the hospital and clinic upgrade, the new sidebar, monthly billing, the end of a subscription, and the hotel's release.

**How to use this list:** read the major ones. If you disagree with one, tell Claude its number and what you want instead. If you say nothing, it stays as it is.

**Look at these three first**, because they decide who can see or change what:

- [M-5](#m-5-only-the-admin-sees-the-activity-history): nobody but the Admin can check the Admin
- [M-4](#m-4-the-registrar-sees-no-money-the-finance-admin-sees-no-grades): what the Registrar and the Finance Admin cannot see
- [M-2](#m-2-the-school-rules-have-no-switch-in-the-app): why a school cannot change its own rules

---

## Major decisions

### School: who can do what

#### M-2. The School rules have no switch in the app

- **Decision:** Corex sets the three rules for each school: the Principal approves grades, only the Finance Admin changes money, and payments wait for a check.
- **Why:** an Admin could otherwise switch a rule off, take a payment, and switch it back on.
- **To change it:** small. Add switches to Settings.

#### M-3. A payment reference works only once

- **Decision:** the same reference is refused anywhere in the school, even with different spaces or capitals. Rejecting or voiding the payment frees it.
- **Why:** it stops one mobile money message from being used twice.
- **To change it:** small, but it weakens the protection.

#### M-4. The Registrar sees no money, the Finance Admin sees no grades

- **Decision:** the Registrar sees no fees or balances. The Finance Admin sees no grades or attendance.
- **Why:** the table of roles you approved says so. One drawing showed it differently.
- **To change it:** small.

#### M-5. Only the Admin sees the activity history

- **Decision:** the Principal cannot open it.
- **Why:** the approved table of roles says so. The weak side is that nobody else can check what the Admin did.
- **To change it:** small. Open it to the Principal.

#### M-8. Published grades keep their weight

- **Decision:** the weight of a marking period is locked once a grade in it is published. To change it, the Principal first reopens the grades and gives a reason.
- **Why:** otherwise an average that families already saw could change without a trace.
- **To change it:** small.

### School: what is left out for now

#### M-6. Corex sends no WhatsApp messages itself

- **Decision:** the button opens WhatsApp with a prepared text. Staff can change it, then send it.
- **Why:** no cost per message, and no messages by mistake.
- **To change it:** large. Automatic sending is a project of its own.

#### M-7. People make the timetable

- **Decision:** staff type it in, and Corex refuses clashes. It does not make a timetable for you.
- **Why:** automatic timetables are outside the agreed first version.
- **To change it:** large.

#### M-12. Corex moves students in from Excel, not the school

- **Decision:** it is a command that Corex runs, not a page in the app. It takes students, their classes and one guardian each. Fees and old balances are not included.
- **Why:** the website sells this as a service. Old balances are money, so the school must check them first.
- **To change it:** medium. A page for schools is a new block of work.

### Release and running

#### M-1. The School upgrade was merged

- **Decision:** Claude took your "auto pilot" message as the yes to its question about merging.
- **Why:** everything was tested, and the demos hold sample data only.
- **To change it:** Claude can put the old version back.

#### M-9. The admin's checks move to your own database

- **Decision:** the "system down" check will run every 10 minutes and the daily check at 07:00, for free. GitHub's schedule stays as a backup.
- **Why:** GitHub ran the 10-minute check 3 to 10 hours apart, so an alert could arrive hours late.
- **To change it:** small. One command switches it off.

#### M-10. Only finished work is deployed

- **Decision:** Vercel deploys the `main` branch only. Unfinished work no longer gets a preview address.
- **Why:** the free plan allows about 100 deployments a day, and the previews used them up on 23 December.
- **To change it:** small. One setting per app.

#### M-11. One known weakness of the phone app stays

- **Decision:** an admin with technical skill can make their own computer stay signed in as long as a phone does.
- **Why:** they still need their own password and code, it gives no extra rights, and it shows as a phone in Settings.
- **To change it:** medium. It needs Google's device check.

### Corex Loyalty

#### M-13. Guests have no account and no password

- **Decision:** the card belongs to the phone that joined. A phone number alone never opens a card. For a new phone, a waiter shows a code that works once, for ten minutes.
- **Why:** nobody wants another password for a restaurant. A number alone would let anyone open someone else's card.
- **To change it:** medium. A code by SMS would work too, but every message costs money.

#### M-14. Only the owner changes the stamp card and the settings

- **Decision:** managers see guests, ratings and reports, and can cancel stamps. Waiters add stamps, give rewards and see only their own stamps of the day.
- **Why:** a discount is money. The person who pays for it should set it.
- **To change it:** small.

#### M-15. Joining gives no stamp

- **Decision:** the first stamp comes when the waiter adds it, with the first bill.
- **Why:** otherwise a new number would be worth a free stamp each time.
- **To change it:** small.

#### M-16. Loyalty clients who pay by the month are invoiced by hand for now

- **No longer needed.** Since 25 December Corex Admin makes monthly invoices by itself, with the five rules you approved. See [M-27](#m-27-time-a-system-is-paused-is-not-billed-by-the-month).

### Corex Church

#### M-17. The pastor sees giving totals, not who gave what

- **Decision:** the pastor sees how much came in, by type and currency. Only the treasurer and the member see what that member gave. A church can open the names to its pastor in the settings.
- **Why:** members give more freely when it stays private, and it keeps the pastor out of doubt.
- **To change it:** small, before or after the build.

#### M-18. The second person counts without seeing the first count

- **Decision:** each person enters their own totals. Corex shows both only when both are in, and the day closes only when they agree.
- **Why:** if the second person sees the first number, it is easy to say "yes, same" without counting.
- **To change it:** small.

#### M-19. The treasurer opens giving on a member's phone

- **Decision:** the secretary sends a member the link to their page. Card, events and Bible work at once. Giving and pledges open after the treasurer allows that phone.
- **Why:** the secretary may not see giving. Without this step they could open a member's link on their own phone and read it.
- **To change it:** small. Without this step it is one step less for the member, but giving is less private.

#### M-20. Check-ins that were not sent stay on the usher's phone after the session ends

- **Decision:** a session in Corex Church ends after 12 hours, and the phone is then cleared, as in the other products. Check-ins and guests that were never sent stay, and go out when the same usher signs in again. Nobody else who signs in on that phone sees them. Signing out by hand still deletes them, after a warning.
- **Why:** an usher who works all Sunday without internet and connects late at night would otherwise lose the whole morning. What stays is small: who came, and the names, phone numbers and wishes of guests.
- **To change it:** small. One line makes Church behave like School, Clinic and Finance again.

#### M-21. A second counter learns which lines differ, never the other person's amounts

- **Decision:** when two counts are not the same, both people see which lines differ ("Tithes in US dollars"), not what the other one counted. Everybody can count again, and the page shows how often somebody changed their count. A third person may also count; the day can be closed once any two people have the same count.
- **Why:** if the first count were shown after a wrong second one, somebody could type anything, read the first count and copy it. Then only one person has really counted.
- **To change it:** small. Showing both counts side by side is quicker to solve, and weaker as a check.

### Hospital and clinic

#### M-22. The product is called "Hospital & Clinic Management"

- **Decision:** the website, Corex Admin and the app use this name from the next clinic release. The demo stays Corex Medical Center, at the same address.
- **Why:** you said "clinic" is too small. The name has both words people search for, and with beds and wards included it is true for hospitals too.
- **To change it:** very small. It is only text.

#### M-23. Corex decides what a client has bought, the client decides what is switched on

- **Decision:** a client's Admin can switch a feature off and on, but cannot add one that was not bought. That button says "Ask Corex".
- **Why:** otherwise anybody could switch on a paid feature for free. Switching off stays easy, so a small clinic sees a simple screen.
- **To change it:** small.

#### M-24. Pharmacy stock is included too

- **Decision:** medicines, deliveries, expiry dates and counting are built after the wards, with a Pharmacist role.
- **Why:** you want as many features as possible, and a ward gives out medicine every day. Without stock, nobody knows what is left. It is its own block, so it can be left out without touching the rest.
- **To change it:** tell Claude before block H9 and it is skipped.

#### M-25. An open bill never keeps a patient in bed

- **Decision:** the system shows what is still open and lets the cashier agree on a date. It does not block going home, and an emergency never waits for money.
- **Why:** holding a patient for a bill is harmful and can be against the law. A system should not do it for anybody.
- **To change it:** Claude advises against it.

#### M-26. The system gives no medical advice

- **Decision:** it shows allergies in red and out-of-range values, but does not check doses or whether two medicines fit together.
- **Why:** a wrong "this is safe" is worse than none. Such checks need a licensed medicine database and medical review.
- **To change it:** large, and it costs money each year.

### Monthly billing

#### M-27. Time a system is paused is not billed by the month

- **Decision:** when you pause a monthly client, no invoices are made. When you set the system to live again, a new month starts that day, and the days in between are free. If the running month already has an invoice, the dates simply go on. An invoice that was already sent stays, and is still owed.
- **Why:** a client who could not use the system would not pay for that time, and you would be voiding invoices by hand.
- **To change it:** small. Say "bill the paused time too".

### The end of a subscription

#### M-28. If Corex Admin cannot be reached, a client's system stays open

- **Decision:** each system asks Corex Admin until when it is paid, and remembers the answer. If Admin is down, or gives no answer, the last answer counts. A system that never got an answer stays open.
- **Why:** a fault at Corex must never close a client who paid. The dashboard shows which systems are not connected.
- **To change it:** not advised.

#### M-29. The new year starts on the day a late client pays

- **Decision:** if the system was already viewing only or closed, the new year or month starts on the day of payment, not on the old date. If they pay in time, the dates go on as before.
- **Why:** they could not work in the days between, so they do not pay for them.
- **To change it:** small. Say "count from the old date".

---

## Minor decisions

Read these only if something in the demo looks odd.

### Trying the demo

1. **Welcome tour:** shows once per role on each device.
2. **"Get this system" on phones:** sits inside the role menu, because three buttons do not fit.
3. **Excel files in the demo:** hold at most 200 rows, because the demo is open to everyone.
4. **Sample activity:** the demo comes with some, because an empty history shows nothing.
5. **Photos in the demo:** visitors see how a photo will look, but none is kept. Strangers could post pictures.
6. **Sample names:** no student has the same first and middle name any more ("Bendu Bendu").

### Students and admissions

7. **Possible doubles:** a second student with the same name and birth date needs a tick to confirm.
8. **Papers, not fees:** admission has a step for papers received. The Registrar does not handle money.
9. **Student photos:** High School only for now. The Admin, Principal, Registrar and Finance Admin see them; teachers and families do not.
10. **ID cards:** print five to a page, to cut and fold, on any printer.

### Grades and reports

11. **Large changes:** a grade that moves 15 points or more is pointed out to the Principal. Nothing is blocked.
12. **Averages and rank:** the class teacher sees class averages, and the Principal sees the class rank. Both write remarks.
13. **Remarks:** a saved remark can be changed but not emptied.
14. **Report card:** parents and students open it from Grades. They have no Reports page.
15. **Reports:** show one row per class, or one per student once a class is chosen.

### Everyday use

16. **Announcements:** the Principal can write them too.
17. **Timetable:** every member can see it, with the teachers' names.
18. **Rejected payments:** families see them, with the reason, for 30 days.
19. **Downloads:** the app keeps no PDF, spreadsheet or other download for offline use, because computers are shared.

### Corex Loyalty

20. **Reading the code:** the camera check runs on the waiter's phone. No picture is sent anywhere.
21. **The guest's QR code** opens the right page from any phone camera too, not only inside Corex.
22. **The guest's screen** updates by itself a few seconds after the waiter adds a stamp.
23. **No internet:** stamps wait on the waiter's phone and are accepted up to two days late. Rewards need internet, so that none is used twice.
24. **New businesses** start with your card: 50% on the 5th visit, 90% on the 10th.
25. **Bills** are entered in the business's main currency.
26. **Joining is limited** to 60 new cards in 15 minutes from one network, because all guests share the Wi-Fi.
27. **Guests without a smartphone** can be added by a waiter and found by phone number.
28. **Deleting a guest** removes the name, number, rewards and messages for good. The stamps stay in the totals without a name.
29. **Removed QR codes** still let guests join, so an old print on a table never fails.
30. **The currency** cannot change after the first stamp.
31. **Every message** ends with a link that stops messages, on WhatsApp too.
32. **A message counts as sent** when WhatsApp opens. If it was not sent, a manager can put it back within a day.
33. **Automatic SMS** starts switched off, also after Corex connects it, because each text costs the client money. At most 200 a day.
34. **Ratings** need at least one visit, and one a day counts.
35. **An invitation link** has its own code, so sharing it in public never shows a guest's rewards.
36. **Allergy questions** are answered from the menu's own list and always ask the guest to confirm with a waiter. AI never answers them.
37. **AI answers are checked** against the menu before a guest sees them. If a dish, price or diet is wrong, the built-in answer is shown instead.
38. **AI answers stop at 1,000 questions a month** for each client, to cap the cost. The built-in assistant then takes over. The number can be changed per client.
39. **Questions are not stored,** and the guest's name, number and card are never sent to the AI.
40. **Waiters** can mark a dish as sold out. Only managers can change the menu.
41. **Each visitor of the Loyalty demo** gets a guest of their own with three stamps, so two visitors never share a card. Guests nobody uses are removed after four hours.
42. **Real phone numbers are never kept in the demo.** A made-up number takes their place, and the join page says so.
43. **A "Next visit" button** in the demo skips to the next day, because the 50% reward would otherwise take a day of waiting for every stamp.
44. **Presenter mode** shows the guest's phone and the owner's screen side by side, in five steps, with a QR code for people in the room.
45. **A dish a visitor marks as sold out** comes back after half an hour, so the menu does not run empty during the day.
46. **The product is called "Customer Loyalty" on the website,** in line with School Management and Clinic Management. The app itself says Corex Loyalty.
47. **Until the Loyalty demo is online,** its buttons say "Ask for a demonstration" and open WhatsApp. Claude changes them to "Try the demo" once the address works.
48. **The home page shows the four systems two by two,** instead of three in a row.
49. **A cancelled stamp that is added again** still thanks the guest who invited that friend. Before the audit the reward was lost.
50. **Warnings about building tools are fixed now** instead of waiting for the weekly updates, because fixed versions came out.

### Corex Church

51. **A church cannot open extra branches by itself,** because each one costs $20 a month. Its settings say "Ask Corex to add one", and Corex raises the limit.
52. **Nobody can change their own role.** Otherwise a pastor could make themselves treasurer and read who gave what. Another head pastor or Corex does it.
53. **A list from Excel fills in what is empty and never overwrites.** People who are already members are found by name, phone and birthday. Before anything is saved, the secretary sees how many are new, completed, already there or left out.
54. **"Not seen in six weeks" counts six different weeks of main services.** Only services where somebody was checked in count, never the weeks of an excuse, and counting starts when the member was added. So a new church with a fresh list does not see everybody as away.
55. **Every branch starts with a Sunday service at 9:00 am.** The office changes the time, adds weekly services and marks which ones everybody is expected at. Services of today and tomorrow are ready by themselves, so a phone opened on Saturday evening works on Sunday without internet.
56. **An usher can start a service nobody planned, for today only.** Other days are for the office.
57. **An usher undoes only their own check-ins.** The office can take anybody off a service, and can add people later from a paper list.
58. **The usher's phone has names and departments, never phone numbers.** A guest's phone number is typed in at the door and then seen by the office only.
59. **Envelopes are part of the count, not added to it.** Cash is counted together, and an envelope says whose part of it was. A day cannot be closed when the envelopes are more than the money counted.
60. **A correction counts on the day it is approved.** A report of an earlier month stays as it was printed; the correction shows in the month it was approved. Mobile money and bank payments count on the day they were sent.
61. **A payment under the wrong name is corrected to zero, then written down again.** Its number becomes free for that, once.
62. **A pastor who approves a correction does not see whose envelope it is,** unless the church opened the names. The reason the treasurer writes is always shown, so the treasurer should not put a name in it.
63. **What somebody gave is left out of the activity log the head pastor reads,** and so are the counts. They are still recorded.
64. **The treasurer finds members by name or number only,** and sees what they gave. Phone numbers, families and notes stay with the office.
65. **A pledge is paid by ordinary giving.** A campaign has a type of giving, such as Building fund. What a member gives for that type while the campaign runs is taken off their pledge. So one type has one campaign at a time, and nobody writes the same gift twice.
66. **Pastors and the treasurer can start or finish a campaign;** only the treasurer writes down who promised what. A promise can be changed or cancelled with a reason, and the old amount is kept.
67. **An expense can cost less than what was approved, never more.** The rest is asked as a new expense. The day it was paid cannot be before the day it was approved.
68. **A pastor can ask for money too, but only when somebody else can approve it.** With one pastor in the church, the treasurer asks.
69. **A paid expense that was wrong is cancelled by a pastor** who did not ask for it or pay it. It is taken off on that day, so an earlier month stays as it was printed.
70. **Photos of receipts are made small on the phone** before they are sent, and cannot be taken away afterwards. At most six for one expense.
71. **A guest who asks for a visit, prayer or membership goes on the soul-winning list by themselves.** The first step is a call. Somebody who comes back with the same phone number is one person, not two.
72. **A department head sees only the people given to them,** and the notes about those people. The office sees everybody.
73. **A person in follow-up opens on their own page,** and not beside the board as in the mock-up: the notes need the room. "Calls and visits this week" and "This quarter" stand below the board.
74. **Services of every week are on the list of events by themselves.** An event can be for everybody, one department or people you choose. A cancelled event stays on the list, so nobody comes by mistake.
75. **Corex writes messages, a person sends them.** Nothing goes out by itself, also not by SMS, because each text costs the church money. With SMS connected, one press sends up to 200.
76. **Only a text message carries a link that stops messages.** On WhatsApp people simply answer, and the office presses "Asked to stop". Either way they are left out of every list.
77. **Pledge reminders belong to the treasurer** (and to pastors, when the church opened the names). One member gets one at most every four weeks, and the activity log does not show who.
78. **A WhatsApp message can be put back for one day,** for when somebody opened it and did not send it.
79. **The Bible's old spellings follow the most used printing.** Two free copies of the King James Version were compared word by word; 52 verses had two spellings of a name or word, and Corex uses one everywhere. The titles of 116 Psalms are shown above verse 1.
80. **Everybody who signs in may read the Bible,** ushers too. It is kept on a phone only when somebody presses "Save for offline" or searches, because it is about 1.2 MB. Putting a passage into an event or a message is for the office.
81. **A certificate can be printed only after a pastor signed it.** Signing in Corex means "this is right"; the paper still gets a signature by hand.
82. **A pastor signs exactly what they read.** When the office changes a word in the meantime, Corex asks the pastor to read it again.
83. **The QR code on a certificate opens a page that says if it is real,** with the name and the date. A cancelled one shows only its number and "not valid".
84. **The words on certificates are standard:** "was baptized in the name of the Father, and of the Son, and of the Holy Ghost". A church that says it another way tells us, and we change it.
85. **A pledge is on a giving statement only when the statement runs up to today,** because what is left is as of today. Payments still being checked are never on it.
86. **The secretary has the reports about people, the treasurer the reports about money,** pastors both. Giving statements name who gave, so pastors see them only when the church opened the names.
87. **The treasurer opens giving with six numbers** that only the member's phone shows, read out or shown in person. So nobody can open it on a phone of their own by asking.
88. **A member's page opens on at most three phones.** A fourth one closes the oldest. The member sees all of them and can close a lost one; the office can too, and sees only the kind of phone.
89. **A link is sent to one person at a time,** from the member's record or from "Their own pages" on the Members page, which lists everybody without a page. A new link stops the one before it.
90. **Only the card and the Bible open without internet** on a member's phone. Giving and events are never stored there, and closing the page removes the card.
91. **A member can write down mobile money or a bank payment, not cash.** Cash is counted at church. At most ten can wait for the treasurer at the same time.
92. **A member's page shows giving of this year and last year.** An older statement comes from the treasurer.
93. **A member who moves leaves departments and coming events behind.** Attendance, certificates and their family go along. Gifts and pledges stay with the branch that received them, and the member still sees everything on their own page.
94. **The family goes along only when somebody ticks it,** and the other branch accepts each person. A person who works in both branches can ask and accept.
95. **"All branches" shows one week, Monday to Sunday.** So a church that meets on Saturday and mobile money sent during the week are both counted. Only closed and checked money is in the totals.
96. **The chosen branch is remembered in the browser** for every page and report. It only narrows what is shown; the database still decides what somebody may see.
97. **A branch can be closed only when nobody and no money is left waiting in it.** Its records stay, it can open again, and it no longer counts in the plan. The main branch cannot be closed.
98. **A giving statement says when the member also gave in another branch** that is not on it. It does not say where or how much.
99. **Every visitor of the Church demo opens the same member's page,** Grace Toe, with her giving open. A visitor's phone is forgotten after four hours.
100.  **In the Church demo people work on sample records but do not rewrite them.** They approve, check, sign and follow up; names and amounts stay, and nothing is cancelled.
101.  **Phone numbers typed in the Church demo are replaced by made-up ones,** as in the Loyalty demo. Sample numbers cannot be called, because one of them may belong to somebody.
102.  **The sample campaign is called "New church roof".** It uses the Building fund. The numbers are about those of the mock-ups, not exactly the same.
103.  **The dashboard greets by time of day** ("Good morning") and shows birthdays of the next seven days and the next three events, as in the mock-up.
104.  **A birthday on 29 February** is shown on 28 February in other years.
105.  **The product is called "Church Management" on the website,** like School and Clinic Management. The app itself says Corex Church. It is no longer on the list of systems built on request.
106.  **Until the Church demo is online,** its buttons say "Ask for a demonstration" and open WhatsApp, as for Customer Loyalty. Claude changes them once the address works.
107.  **The home page shows two systems in the first row and three in the second,** because there are five now.
108.  **A gift can have one waiting correction.** Before, two treasurers could each ask for the same one, and both could be approved.
109.  **One person can count the same offering 30 times at most.** More tries would show what the other person counted.
110.  **A person who is forgotten stays on the "no messages" list if they asked for that,** as a phone number without a name. Otherwise the church could write to them again by mistake.
111.  **The home page shows School, Clinic and Finance first.** You asked for three with a button for the rest. These three have a demo online today; Customer Loyalty and Church Management appear with one press, on the same page.

### Hospital and clinic

112.  **The hospital work is on its own branch.** You suggested it. Today's release stays as it was tested, and both come together after it.
113.  **The word on the screens is "Doctor",** not "Clinician". Nurses and patients say doctor. A dentist or physiotherapist is a doctor in the system too.
114.  **The Lab and the Pharmacist do not see the patient list,** appointments or the queue. They will see only the tests and prescriptions that are waiting for them.
115.  **The Lab and Pharmacist roles can be given only while their feature is on.** A center without a lab never sees the word.
116.  **In the demo, visitors can look at Settings but not change them.** Before, the page was almost empty there. Now they see every feature they could choose.
117.  **A closed visit takes corrections, never a new note.** A new note there would look as if it had been written during the visit.
118.  **A booked patient goes straight to the doctor they booked,** without asking again. The doctor can still hand the patient back.
119.  **A doctor can take a patient from a colleague's list,** after a question on the screen. Sick doctors and busy days happen, and the change is kept in the activity log.
120.  **The consultation fee comes from your price list,** at the price of the day the patient arrives. Changing the price later does not change what is already owed.
121.  **An insurance or company bill does not hold the patient.** They pay later, so the patient goes to the doctor once the bill is made.
122.  **A patient who leaves without being seen owes no fee.** If they paid already, the money is given back as a refund (next block).
123.  **A referral inside the center has no second consultation fee.** It is the same visit.
124.  **The front desk sees that a fee is not paid, and how much. It does not see the list of what was ordered,** because a test's name can say why somebody came.
125.  **"About 45 minutes" comes from how long that doctor's own visits took in the last 60 days.** A new doctor starts at 15 minutes for each patient.
126.  **Approving a refund is the moment the money counts as given back.** There is no third step for the cashier to tick.
127.  **A refund lowers the bill first.** The patient gets back only what they paid beyond the new total, so nobody receives money while they still owe some.
128.  **Every refund needs a second person, always.** A center with one Admin who also takes payments needs another Admin for this. There is no switch to turn the rule off.
129.  **A payment typed by mistake is cancelled with its whole receipt,** also when it was paid in two ways. A receipt is right or wrong as a whole.
130.  **The Admin gives a discount on a finished bill that still has something to pay.** For money that was already paid, a refund is the way.
131.  **After a discount, a refund gives back what was really paid** for that service, not the full price.
132.  **A service that was done cannot be taken off the list.** It has to be paid, or the Admin gives a discount.
133.  **A service that is done before it is paid is allowed.** The screen shows "To pay", but the system does not stop a nurse from helping somebody.
134.  **A visit can be closed with something paid and not done, after a clear warning.** The doctor may have a good reason, and the cashier can then ask for the refund.
135.  **The Admin sees bills but does not take payments.** Whoever approves refunds should not hold the cash box.
136.  **The cash report shows money given back as its own line, below zero,** on the day it was approved. The total is what must be in the cash box.
137.  **Products are part of the price list,** marked "Product". A sale in dollars and one in Liberian dollars are two bills.
138.  **The nurse sees that a result is there, not what it says.** Only the doctors and the lab read results. A nurse gets them for patients in a bed, when the wards are built.
139.  **Women and children can have their own normal values.** A child is under 13. When a test has no values for children, the system shows no "low" or "high" for a child instead of guessing.
140.  **Fifteen common tests come with usual normal values as a start.** Every lab must compare them with its own machine before using them. The page says so.
141.  **The lab can send a result that is not paid yet,** after a clear "Pay first" on the screen. The system does not hold back a result a doctor needs.
142.  **A test counts as done when the lab sends the result.** Nobody ticks it by hand, and the same test cannot wait twice in one visit.
143.  **The doctor of the visit marks a result as read.** When that doctor no longer works there, any other doctor can.
144.  **A test for an emergency patient is urgent by itself,** and urgent tests are on top of the lab's list.
145.  **The lab or the Admin sets what a test measures.** Results that were sent keep the normal values of their own day.
146.  **Lab tests cannot be switched off while a test waits for a result.**
147.  **The doctor ticks "I checked the allergies" for every single medicine** when the patient has an allergy. The system shows the allergy in red, but never says that a medicine is safe.
148.  **Only doctors read prescriptions for now.** The pharmacist gets them with the pharmacy block, ward nurses with the wards block.
149.  **A prescription is never changed.** A mistake is taken off with a reason and written again.
150.  **The old text box for medicines is gone from new notes.** Old notes keep their text.
151.  **The front desk, the doctor and the cashier see a plan's treatments, prices and the doctor's short note,** but never the diagnosis. The form tells the doctor who reads the note.
152.  **The way of paying can change until something is on a bill.** After that only stopping the plan changes it.
153.  **A patient who comes for a plan session pays that session, not a new consultation.**
154.  **In parts means 2 to 12 payments with dates.** A payment that is not due yet waits in "Payments to come"; after its day it is marked as late. Nothing is blocked by itself when a patient pays late.
155.  **Stopping a plan charges only what the patient received.** If more is on a bill already, the page shows how much and the cashier asks the Admin for it.
156.  **Treatment plans cannot be switched off while a patient is in the middle of one.**
157.  **Online booking opens only when three things are set:** opening hours, at least one doctor, and at least one service. Until then the page says to call the center.
158.  **A patient sees only free and taken times,** never who took them or why a doctor is away.
159.  **Patients can move or cancel their own booking** on the phone they booked with, until the visit. Another phone sees nothing.
160.  **One phone can have five open bookings,** and one internet connection can make 20 an hour, so a family can book but nobody can fill the calendar as a joke.
161.  **A booked patient cannot be checked in before reception has found or made the record.** The system shows records with the same number, name or birth date; a person decides.
162.  **Reception can correct a wrong choice until check-in,** unless the deposit was already used on the other patient's bill.
163.  **When the cashier does not find the money, the booking stays.** The patient sees "Not found" and can type the reference again.
164.  **A deposit counts in the day the cashier confirmed it,** once. Using it on a bill later is not counted as new money.
165.  **Only an Admin gives a deposit back,** and never the one who confirmed it. What is not used waits for the patient's next bill.
166.  **A reminder says when and where, never why.** It goes out the day before: by WhatsApp with one press, or by SMS every morning if the client connected an SMS account.
167.  **The demo keeps no real phone number and no birth date** typed on the booking page.
168.  **A night belongs to the ward where the patient is at midnight.** The system adds it by itself, with the price of that day. Nobody types nights by hand.
169.  **Somebody who comes and goes home on the same day pays one night.** Each center can change this to nothing.
170.  **The doctor asks for a ward, the front desk chooses the bed.** It may be a bed in another ward when the first one is full.
171.  **After every patient the bed waits for cleaning,** and nobody can get it until the front desk or a nurse presses "It is clean".
172.  **Only a doctor lets a patient go.** A nurse can write down only that somebody leaves against medical advice.
173.  **The bed board says "Going home" or "Leaving", never why.** Reception and the cashier see names and beds; the reason for the stay is for doctors and nurses.
174.  **A visit stays open while the patient is in a ward,** so everything of the stay is in one place.
175.  **Money paid when a patient gets a bed counts at once,** because the cashier has it in the hand. It has its own printed receipt and comes off the bill later.
176.  **The cashier can make a bill during the stay.** New nights then go on the next bill.
177.  **A ward or a bed with a patient cannot be closed,** and the wards cannot be switched off while somebody is in a bed or waits for one.
178.  **The nurse or the doctor chooses the hours of each medicine.** The system only suggests them, so nothing is on the chart that a person did not decide.
179.  **A dose can be ticked from one hour before its time.** One given outside the times goes on the chart too, and the same medicine cannot be ticked so twice within five minutes.
180.  **Vital signs in a ward are due every 6 hours** until the doctor chooses something else.
181.  **Somebody of the next shift says "I have read this".** The person who wrote the hand-over cannot do that for them.
182.  **The nurse reads results, medicines and ward notes only while the patient is in the bed.** After that only the doctors do.
183.  **The doctor writes the medicines for home apart from those of the ward,** and only they are on the paper the patient takes along.
184.  **The summary for the patient is final once it is signed.** A correction is a new paper that says what was wrong in the first.
185.  **An unsigned summary or an open bill never keeps a patient in bed.** The page shows what is still open, and does not block.
186.  **When a patient has died, the appointments still to come are cancelled and no reminder goes out.** Only a doctor writes it down or takes a mistake back. In the public demo this is switched off on the patient record.
187.  **The bill never names a medicine.** It says "Medicine from the pharmacy" and the price, because the name can give away the illness. Doctors, nurses and the Pharmacist see the name.
188.  **The Admin sets the prices and sees every count, never who got what.** The Pharmacist cannot set a price. A price of 0 means the patient gets it free.
189.  **Patients pay before they get a medicine.** Emergencies and patients in a bed get it at once, and it goes on their bill.
190.  **What is prepared is kept for the patient for 24 hours, or until they come once it is paid.** Nobody else can get it in that time.
191.  **A prescription leaves the pharmacy's list after 7 days** when nobody came for it. If the patient pays later, it comes back by itself.
192.  **The Pharmacist can write "Buys it elsewhere".** The doctor then sees that the patient did not get it here.
193.  **A mistake is taken back with a reason,** and the medicine returns to the stock. If it was paid, it can be given again at once or the money goes back through a refund.
194.  **The system suggests how many to give** from the dose, the times and the days. The Pharmacist decides.
195.  **Medicines past their date stay on the list in red** until the Pharmacist throws them away and counts 0. They can never be given out.
196.  **The Admin's start page shows what was billed for each kind of work,** next to the money received. One payment can pay for a test and a bed together, so only the bills can say what the money is for.
197.  **The bars on that page compare US dollars.** Liberian dollars are written next to them and never added.
198.  **"Needs you" is different for each role.** It lists only what that person can do something about.
199.  **A bill counts as old after 30 days** and then shows up on the start page of the Admin and the Cashier.
200.  **The Admin has a page Staff activity:** who did what and when, who opened which record, and who signed in.
201.  **That page leaves out what is medical.** It says that something was added to pay, not what it was. Stock changes are left out too, because their time would show who got which medicine.
202.  **The Lab and the Pharmacist each get one report, about their own work.** The Cashier gets the money reports, the Admin all of them.
203.  **The ward report counts nights slept.** Tonight is not over, so it does not count yet.
204.  **The demo has eight people to try.** The new ones are the Lab, the Pharmacist and the Patient, who books on a phone without an account.
205.  **The website says "Hospital & Clinic Management" everywhere,** also in the quote form, the menus and Corex Admin. Invoices that are already sent keep the old name.
206.  **The product page lists the features to choose from.** What every client gets is above it, so a small clinic sees that it does not have to buy a ward.
207.  **The price on the website stays $2,500, $600 and $3,500,** as the price of what is always included. The features say "In your quote" until you set their prices.
208.  **In System status the demo keeps the name "Clinic demo",** so its history stays in one line.
209.  **On a laptop the front desk shows no round initials,** so the doctor's column fits. A long name no longer covers the patient number; the same fault was fixed in the lists of School, Loyalty and Church.
210.  **Without internet, the hospital app shows only the front desk, the patient search and the registration form.** Everything medical needs a connection, so a lost phone holds less.
211.  **A cashier cannot type a price or a date on a bill,** also not past the app. The price list and the day decide.

### The sidebar in every system

212.  **A long name at the foot of the sidebar stays on one line.** The full name shows when it fits, otherwise the first name and an initial ("Emmanuel S."), or the title and last name ("Dr. Kpan"). Pointing at it, or opening the account menu, shows the whole name.
213.  **When the sign-in service does not answer, the page says so.** It used to say the email or password was not correct, also when both were right. In Corex Admin such a try also no longer counts towards the 15-minute pause (you approved this on 24 December); wrong passwords and codes count as before, and the activity log shows both.

### Monthly billing

214.  **A go-live day that you enter late starts with the month that is running.** Older months are never invoiced afterwards.
215.  **The first invoice is ready the moment you mark a system live,** not the next morning. With client email on, it goes out by itself the next morning.
216.  **An invoice that you send late is due 7 days after you send it** (changed by 236). The next months keep their dates.
217.  **No longer used.** Now no new invoice is made while one is unpaid.
218.  **The last day is the first new month at least 30 days after the notice,** and never before a day that is already invoiced. A yearly client keeps the year they paid for.
219.  **A client who gave notice before going live simply ends,** with nothing to pay.
220.  **A new price or extra counts from the next invoice.** Invoices already made keep their price.
221.  **Changing between yearly and monthly waits until the open invoice is paid, voided or deleted,** so no client gets two invoices for the same time.
222.  **To skip a month, change the date of the next month.** Admin refuses days that are already on an invoice.
223.  **A draft that you delete is made again the next morning,** as long as that month is still open.
224.  **A setup of zero is not possible.** Every contract in Admin needs an amount above zero. To give the setup away, type a small amount and do not invoice it.
225.  **"Create next invoice" makes the same invoice as the daily check.** Before, a renewal made by hand opened an empty form with the numbers filled in, and could differ.
226.  **If one client's invoice cannot be made, the others still get theirs,** and the log names that client. Before, one problem stopped the whole morning.
227.  **Setting a system to Paused or Ended now also stops its invoices.** Before, a yearly client whose system was ended still got a renewal invoice. This fault was already there.
228.  **Yearly and monthly amounts are never added together.** The Clients and Subscriptions pages show two totals.
229.  **The WhatsApp text for a late invoice is now a reminder,** also for yearly invoices and single payments: "was due ... and is not paid yet. If you have already paid, please tell us."
230.  **A client who bought the system stays "Active" when their maintenance ends.** They still own it.

### The end of a subscription

231.  **The line at the top of a client's system** shows to their Admin from 30 days before the end, and to all staff in the last 3 days.
232.  **It never names an amount.** Staff should not read what the system costs.
233.  **While they can only look,** every button stays where it is. Whoever tries to save gets one sentence that says why, and what was typed is not lost.
234.  **A patient can still cancel a booking** when a hospital can only look. Booking and moving are off, and the page says to call. People can always stop messages, and anyone can always check a church certificate.
235.  **SMS messages stop too** when nothing new can be added.
236.  **A client always has at least 7 days after you send an invoice,** also when you send it late.
237.  **An invoice that was never sent closes nothing.** The mistake would be ours.
238.  **"You" in Admin is the first admin account.** Only that account sees "Give more days".
239.  **A system asks at most twice an hour while it is paid,** and once a minute when it is not, so it opens fast after a payment.
240.  **It sends only a random number,** no name and no password. Whoever knows the number sees two dates.
241.  **The rule is checked in the system itself, not in the database.** The database stays open for backups and for your export.
242.  **Setting a client to Paused or Ended in Admin** closes their system at once, if it is connected.
243.  **Website clients are not closed by themselves.** The dashboard says "close it by hand".
244.  **Handover clients whose maintenance ends** show as "Support stopped". Their system goes on.
245.  **WhatsApp and email texts say what happens after the last day,** so nobody can say they did not know.
246.  **The phone message the day before** has no client name, like the others. It comes with the payment messages, which are on by default.

### Tables and openers

247.  **Openers:** Letters rise for School, College and Church. Straight to work for Hospital & Clinic, Finance and Loyalty. Circuit connects for Corex Admin. The website has none.
248.  **Only on phones,** once each time the app is opened, about one second, and a tap skips it. Computers and tablets come later, as you said.
249.  **People who switched off motion on their phone** see a still picture for a moment.
250.  **The stripes in tables are lighter** than in the mock-up, so the dark heading stands out and red and green stay easy to read.
251.  **Printed papers and PDFs stay as they were.** Dark blocks use a lot of ink.

### The hotel's release

252.  **The empty offline page stays on a device after signing out,** in every system. It says "You are offline" and holds nothing about anybody. Before, the screen stayed white.
253.  **The status check also watches the Loyalty and Church demos.** The hotel demo is added when it is online.
254.  **The browser tests on GitHub have a fourth part for Hotel,** so they stay quick.

255.  **The sample hotel can be built on every weekday, and a test builds it for all seven.** It was only right on Fridays. On other days the nightly rebuild stopped and the demo kept its old data.

256.  **The exports of leads and of the activity log have up to 5,000 rows, as planned.** Before, a file ended at 1,000 rows without a word.

257.  **A button with a long name in it goes over two lines on a small phone,** in every system and in Corex Admin. "Change Artemether-lumefantrine 80/480 mg" made the pharmacy page wider than the screen.

258.  **Signing in to a demo no longer shows "The demo could not be reached" on the way.** The message flashed at every sign-in and change of role, for about two seconds on a slow connection. The card now says "Signing in..." until the dashboard is there.
259.  **What somebody types no longer ends in the web address.** When a button was pressed before a page had finished loading, on slow internet for example, the browser put the whole form in the address, a password too. It now sends it hidden, in every system, and a rule in the code checks every new form.
260.  **The hotel and the hospital load each page once.** The part that keeps pages for work without internet loaded every page a second time, also the pages it never keeps. That cost mobile data and time.
261.  **A save leaves the offline part alone.** Every save also threw away the finished file that lets a system work without internet, and the server had to make it again. A page could then stand still, and on a client's own server the file could be missing until the next release. A save now refreshes the pages of the system only.

---

## Business Hub

What Claude decided while building the hub. Say the number and what you want instead.

**HUB-1. The first release has eight tools, not nine.** The susu handbook and the email sign-up come later. The page does not mention them.

**HUB-2. If a page still has a [PLACEHOLDER], the release build stops.** Previews and tests still work, so building goes on while your answers are open.

**HUB-3. The susu guide leads to the free tracker** until the handbook exists.

**HUB-4. Hub pages look for changes every 2 minutes.** The first visitor after that starts the refresh, and the next one sees the change. That keeps it inside the 5 minutes you asked for.

**HUB-5. The pages promise only what is there.** Until you publish a template, the hub and the homepage speak of guides and calculators only. The Templates menu item appears with the first template.

**HUB-6. "Home" leaves the website's menu when there is no room for it.** With Business Hub added, the menu no longer fits on one line on small laptops. The logo still leads home, and the phone menu still has Home.

**HUB-7. The loan calculator puts the rounding in the last payment.** Every payment is in whole cents, so the last one can differ a little. The page shows it, and the table always adds up exactly.

**HUB-8. The cost calculator starts with example costs for Handover: $240 a year for a server and $300 for support.** The page says they are examples, not Corex prices. For Loyalty and Church it starts with your own maintenance price instead ($300 and $400 a year). Visitors can type their own quotes.

**HUB-9. For Loyalty and Church the visitor can also compare paying by the month,** with the prices you approved. No price was changed.

**HUB-10. Money from sold files is not in Billing or in the Money report.** The Orders page shows the total. Orders have their own numbers, for example BH-26-12-001. Ask your accountant whether you want a receipt for each one.

**HUB-11. A buyer's name and number are removed 2 years after the order.** The sale itself stays, without the name. The Privacy policy says so. The activity log never holds them, because nothing in it can be removed.

**HUB-12. A hidden tool gives visitors nothing, but links that buyers already have keep working.** They paid for the file. A refund stops a link for good.

**HUB-13. "See the page" gives a link that works for one hour,** also for people who are not signed in. Downloads and orders are switched off on it.

**HUB-14. Files are opened and checked before they are accepted.** Refused: macros, links to other files, data connections, embedded files, a password on the file, and files that only have the right name. If the file's properties name a person, Admin tells you, because everyone who downloads the file can read it.

**HUB-15. One internet connection can start 120 free downloads in an hour.** Many people in Liberia share one connection, so the limit only stops machines.

**HUB-16. A corrected version reaches old links by itself.** A buyer who still has downloads left gets the newest version with the same link.

**HUB-17. The price of an order can differ from the price of the tool,** for example when you give a discount. The order records what you received.

**HUB-18. The workbooks are not in the repository.** You have them from the chat, with pictures of the sheets and the texts to type in Admin. Keep a copy: the nightly backup does not cover files.

**HUB-19. A susu payment always fills the oldest open contribution first.** A member who misses week 3 and pays in week 4 still owes one week. The file says so on its first page.

**HUB-20. In the cashbook, changing money is one line with both sides.** With two lines, people forget one of them and the balance is wrong. The rate and a fee come out of the two amounts.

**HUB-21. A payment in the other currency counts only with a rate that the school types.** The tuition tracker has no fixed rate and never adds USD and LRD together.

**HUB-22. Every example uses a fixed date and says so in orange.** Otherwise the example would look late to everybody who opens it next year. Deleting the example brings back today's date.

**HUB-23. The guides use invented examples and say so.** The rate of 190, the susu of ten members and the school fee of $180 are examples. Tests work out every sum.

**HUB-24. The susu guide names two papers of the Central Bank of Liberia and tells people to ask.** One is the bank's list of regulations, the other its microfinance framework of 2009. Claude read both on the bank's website. Nothing there is written only for susu groups, so the guide says that too. The loan calculator has one line for people who want to lend. To change it: have a lawyer or the Central Bank confirm, and tell Claude what to write.

**HUB-25. The live website cannot be released while a name or a time is missing.** The build stops and names the file and the word, for example [AUTHOR NAME]. The website that is online stays as it is. Previews and tests go on.

**HUB-26. A guide shows its Excel file only after you publish the file.** Before that, the orange part with the file is simply not there.

**HUB-27. Cash and USDT are now on the Pricing page too.** The Terms already named them, the Pricing page did not. Both pages and the file pages now read one list (`waysToPay` in `apps/web/content/pricing.ts`). Bank transfer is "USD bank transfer", as on the Pricing page before.

**HUB-28. The Terms have a section for files, and the 7 days are an exception in the Payments section.** A paid file that does not open or is not what we described is fixed or paid back when the buyer tells you within 7 days of getting the link. All other delivered work is still not refunded.

**HUB-29. The short address corexlr.com/terms works.** It leads to the Terms. The cashbook has this address on its first page.

**HUB-30. If removing old names or old quote requests fails, the day's reminders still go out.** Before, a failure there stopped the phone message and the client emails of that day, and they were not sent later. The failure is now reported at the end.

**HUB-31. The upload check refuses a file in which words are hidden,** for example inside a comment. Excel does not save files that way, so a normal workbook is never refused for it.

**HUB-32. The Contact page says "Typically within 1 hour, day and night" for WhatsApp, email and quote requests.** The words are yours. The office hours (Monday to Saturday, 9:00 to 18:00, closed on Sunday) stand apart, and Google also gets them. The Terms still say that support for Managed clients is given "during working hours", because that is a contract and yours to change. To change it: tell Claude the times you prefer.

---

## Hotel

The plan with the seven choices you approved on 25 December 2026 is in [hotel-plan.md](hotel-plan.md). Smaller decisions made while building:

**HOTEL-1. Prices are in one currency for the whole hotel,** the one chosen at the start, normally US dollars. Guests can pay in the other one, and the bill then shows both amounts and the rate.

**HOTEL-2. A season changes the usual price of a night by a percentage and wins over the weekend price.** Two seasons can never cover the same night, so every night has one price. The system refuses the second one.

**HOTEL-3. The Manager sees prices and rules but cannot change them.** Rooms, types and seasons are also changed by the Owner only.

**HOTEL-4. The ID number and "Walk-ins without internet" belong to every hotel.** The others are ordered from Corex. The ID number starts switched off, because fewer personal details are safer.

**HOTEL-5. The Manager's limit for an expense in Liberian dollars starts at L$40,000,** about US$200. The Owner changes it under Settings.

**HOTEL-6. A guest has one name field**, not first and last name, as people say it at the front desk. Two guests may have the same phone number: a family shares one.

**HOTEL-7. A booking can wait 48 hours for its deposit.** After that the rooms are free again by themselves. The front desk chooses this for each booking.

**HOTEL-8. Moving a guest to a better room keeps the agreed price,** unless the front desk chooses the price of the new room. So a guest you have to move does not pay for it.

**HOTEL-9. The activity log says that a guest's details changed, never which name or phone number.** The log cannot be changed, so it must not hold what a guest may ask you to remove.

**HOTEL-10. Only the Manager and the Owner close a room for repair.** A closed room earns nothing, so the front desk cannot hide one and sell it for cash. Everybody in the house can report a problem and say that it is repaired.

**HOTEL-11. A guest who leaves early does not pay for the nights that are left,** and those nights are free for others at once. One night is always paid. If the hotel wants to charge more, the front desk adds a line to the bill.

**HOTEL-12. A guest who arrives a day late still pays from the first night booked,** because the room was kept. The front desk can change the days before check-in.

**HOTEL-13. The Owner can remove a guest's details for good.** Name, phone number, notes and ID number go. The stays and the bills stay, without the name.

**HOTEL-14. One booking has one bill, for all its rooms.** The deposit is a payment on that bill. When a guest leaves and others of the booking stay, nobody has to pay yet. The bill must be paid when the last room leaves.

**HOTEL-15. A night goes on the bill when it begins.** The first one at check-in, every other one at 18:00, the time until which a late check-out is allowed. Until then a guest who leaves pays for a late check-out, not for a whole night.

**HOTEL-16. Tax is inside the price.** The guest pays exactly what was agreed. The bill says how much tax is in it. If a hotel wants the tax on top, it raises its prices by the tax.

**HOTEL-17. Taking a line off a bill needs a second person,** because it is money. The front desk may take back alone what the same person added on the same day, and discounts. The Owner may take back every line alone.

**HOTEL-18. A payment that was written down wrong is taken back by the Manager or the Owner, never by the person who took it.** Money that really goes back to the guest is a refund: one person asks, another approves.

**HOTEL-19. A late cancellation keeps the deposit, up to the price of the first night.** The rest goes back. If no deposit was paid, the system asks for nothing.

**HOTEL-20. The cash box is counted, not the day.** A count takes every payment that was not counted before, so no money can fall between two days. Every count is kept, also when somebody counts again, and the Manager sees all of them.

**HOTEL-21. In the morning the day before can still be closed.** Money of the new day that is already in the box is expected in the count, but stays money of the new day.

**HOTEL-22. Mobile money belongs to the day on which somebody found it in the account.** So a closed day never changes when an old payment is found later.

**HOTEL-23. The Manager's limit for expenses counts everything the same person asked for on one day.** So a large expense cannot be cut into small ones. When the Owner asks for an expense, the Manager is only the second person and the limit does not count.

**HOTEL-24. Only a computer that the Owner names works fully without internet.** The Owner does it on that computer, in Settings, Computers. Any other computer or phone says that it needs the internet, because a list of guests must not lie on every device. To change it: `add_computer` in `0006_offline.sql`.

**HOTEL-25. Each front desk computer keeps a few free rooms for tonight, 1 for every 12 rooms.** Nobody else can sell them while it is kept, so a guest at the door gets a room without internet and it can never be given twice. The Owner can set another number, or 0.

**HOTEL-26. Without internet a walk-in guest gets one night.** A longer stay is made when the internet is back, because only the system knows what is free tomorrow.

**HOTEL-27. When a guest is moved, his old room stays kept until every front desk computer knows it.** Otherwise a computer without internet could check him in to a room that somebody else has now. The same counts for arrivals of tomorrow.

**HOTEL-28. A guest whose booking was cancelled meanwhile, and who was checked in without internet, gets a new booking for one night.** The guest is in the room, so the system must know it. The Manager is told in "Needs attention".

**HOTEL-29. When something was added to a bill meanwhile, the guest who left without internet stays checked out and the bill stays open for 7 days.** The Manager is told how much is missing.

**HOTEL-30. Work from a computer is never thrown away.** What does not fit any more waits in "Needs attention" until a Manager uses it or writes down what was done instead. The person who did it stays the person on the receipt. Nobody can delete work on the computer.

**HOTEL-31. The list on the computer can be used for 36 hours after it was last fresh.** After that it shows a hotel that no longer exists. It is removed when somebody signs out. Work that was not sent stays for the person who did it.

**HOTEL-32. The day cannot be closed while a front desk computer was silent for 10 minutes or has work to send.** The Manager can write down why it is closed all the same, and then its work belongs to the next day.

**HOTEL-33. A computer that is a front desk computer stays one when somebody signs out.** Its secret is in a cookie that pages cannot read. Remove a computer in Settings when it is sold or stolen: it gets no list any more.

**HOTEL-34. The minute signal of the computers is not in the activity log.** It would fill the log with thousands of lines that say nothing. Everything that people do is in it.

**HOTEL-35. The booking page asks for the deposit, but the guest can book first and pay within 12 hours.** The number in the money message can be typed later on the same phone. After three numbers that were not found, the guest has to call. If the hotel did not write down where the money goes, no deposit is asked for.

**HOTEL-36. Protection against people who take rooms and never pay.** One phone, by its secret or its number, has two unpaid bookings at most. All unpaid bookings from the page of the last 24 hours together take a third of the rooms at most, and at least four. Then the page says to call.

**HOTEL-37. Whoever books on the page is a new guest at first.** The page never tells whether somebody is known. The front desk sees "was here before with the same phone number" and puts the two together with one button.

**HOTEL-38. The link for a guest works once and for seven days, and moves the booking to that phone.** The phone that had it before no longer opens it. Looking at the link does not use it up, because WhatsApp opens every link for its preview. The button on the page does.

**HOTEL-39. A deposit that is found only after a late cancelling is kept as well.** Before, the bill would have shown it as money to give back. The rule is the same as in the plan: the first night is kept.

**HOTEL-40. A booking on the page is for one room.** For more rooms the guest books again or calls. The Owner chooses which room types are on the page, how far ahead (first 365 days) and how long (first 30 nights) guests can book.

**HOTEL-41. The unit tests on GitHub run four programs at a time, not ten.** With one more product the ten together made a small test of the shared guided tour run out of its five seconds on GitHub's slow computer. The test and its time limit stay as they are. To change it: `test` in `package.json`.

**HOTEL-42. Only the Owner writes the menu and its prices.** The Manager and the restaurant say what is sold out, nothing else, as with the prices of rooms. A line on a bill keeps the price of the moment it was ordered.

**HOTEL-43. The whole hotel has one cash box.** Cash from the restaurant is counted with the cash of the front desk when the day is closed. A second box with its own count can be added when a client asks for it.

**HOTEL-44. Taking something off a table's bill.** Before anything is paid, the waiter takes off what they wrote themselves today, with a reason; everything else is for the office. The office sees every line that was taken off, with the name, under Restaurant bills. After the first payment the rules of every other bill count, with two persons. When the last line is taken off, the bill is cancelled.

**HOTEL-45. Guests may put food on their room, unless the front desk says no.** On every booking the front desk can change it to "pays at the table". The restaurant sees only the room number and the last name of guests who are here and may sign, and asks the guest for that name.

**HOTEL-46. Food has no hotel tax,** like the extras (breakfast, laundry). The tax of the rooms stays on the nights. Ask an accountant whether the restaurant needs a tax of its own; it is not built.

**HOTEL-47. Mobile money in the restaurant counts when the front desk or the office has seen it,** as everywhere in the hotel. The waiter writes down the number of the message and the table can leave.

**HOTEL-48. The restaurant works without internet on any phone or tablet,** because it keeps no records of guests: only the menu, open bills, and the room and last name of who may sign. Without internet it takes cash for the whole bill, puts food on a room, or keeps a bill open. Mobile money and taking things off wait. The paper then shows a short code; the receipt gets its R- number when it arrives.

**HOTEL-49. What was eaten without internet is never lost.** The price the guest was told stays, and the Manager reads about a difference. If the guest has left the hotel meanwhile, the bill stays open in the restaurant and the Manager is told.

**HOTEL-50. Cash on a restaurant phone that was not sent yet is not known when the day is closed.** The count then shows too much on that day and too little on the next. The front desk computers do warn. Connect the phone before closing the day.

**HOTEL-51. A repair costs what its expenses cost.** "Ask for money" on a repair makes a normal expense, so somebody else approves it. Only the office sees the sum.

**HOTEL-52. Lost and found.** Housekeepers write down what they found, also without internet, and never see whose room it was. The front desk sees the last three guests of the room and writes down who got it back. Only the office can write down that something was given away. Nothing is deleted.

**HOTEL-53. Company accounts: who does what.** Only the Owner agrees prices. The Manager opens accounts, names who may stay, chooses what the company pays, sends invoices and closes accounts. The front desk sees it all, books for a company and takes its money.

**HOTEL-54. What a company pays goes straight on its invoice of that month, never on the bill of the guest.** So the guest sees and pays only their own part. A late check-out goes where the room goes. Something typed by hand ("Something else") is always for the guest.

**HOTEL-55. The limit for meals is for one guest and one day.** A meal over the limit is split: a part for the company, the rest for the guest. The Manager can choose parts of the menu, for example beer and wine, that the guest always pays.

**HOTEL-56. Only people the company named can stay at its cost.** Taking a name off the list does not end a stay that is running. Changing who pays for a booking counts for the nights that are not on a bill yet.

**HOTEL-57. An invoice is sent after the month is over.** The Manager sends it and writes that down; the days to pay start then. Anything that comes later goes on the invoice of the next month. A discount on an invoice is for the office.

**HOTEL-58. One payment of a company can pay several invoices, the oldest first.** What is left over waits for the next invoice and shows as paid ahead. It has one receipt, is checked once, and is taken back as a whole.

**HOTEL-59. A company guest who does not come is not charged to the company by itself.** The office can add a line to the invoice when that was agreed.

**HOTEL-60. An account is closed only when nobody of the company is here or booked and everything is paid.** The same counts for switching the feature off. Old invoices stay.

**HOTEL-61. A hall is taken in half hours, with the time for setting up and clearing.** Two events can touch but never overlap. The database keeps one row for each hall and half hour, so two people who press at the same moment cannot both get it.

**HOTEL-62. By the hour or by the day, whichever the Owner gave a price for.** A day is up to 24 hours from the start, so a wedding until 02:00 is one day. Half an hour costs half. Setting up on the day of the event is free; every extra day the hall is blocked costs the price the Owner sets for that, or nothing.

**HOTEL-63. The agreed price of an event stays.** Change the time or the number of guests, and only that line is written again, at the old price. Another hall, or hours instead of a day, takes the price of today. A line the Manager took off does not come back.

**HOTEL-64. The whole price is on the bill when an event is booked, and it counts in the reports on the day of the event.** Until then it is not shown as money somebody owes. Everything is to be paid by the day it starts, or by a day the front desk chooses.

**HOTEL-65. An event can wait 48 hours for a deposit, like a room.** Then the hall is free again by itself. There is no fixed deposit: any payment keeps the hall.

**HOTEL-66. Cancelling an event before it starts clears its bill.** When money was paid, only the Manager or the Owner can cancel, and they say how much the hotel keeps. The rest goes back the usual way, with a second person. After the start nothing can be cancelled.

**HOTEL-67. An event of a company goes on its invoice for the month of the event.** Who pays cannot be changed later: cancel and book again. Once that invoice is sent, the event does not change any more.

**HOTEL-68. Halls and packages have no hotel tax,** like food and extras. Ask an accountant whether they need a tax of their own.

**HOTEL-69. Rooms for an event are normal bookings, each with its own bill.** The event only shows them together.

**HOTEL-70. The front desk books halls; only the Owner changes halls, packages and prices.** Halls need the internet.

**HOTEL-71. The system writes messages, a person sends them.** The list holds bookings that are certain, guests who arrive tomorrow, missing deposits, events in the next three days, and a thank you after leaving. Each one goes out once: when two people press, the second is told.

**HOTEL-72. "Open in WhatsApp" and "I sent it" are two buttons.** WhatsApp does not tell the system whether something was sent. For one day a message can be put back on the list.

**HOTEL-73. Only guests who agreed get messages.** "No more messages" counts for everybody with the same phone number. A company gets its invoices and receipts without that tick, because it is the one who asked for them.

**HOTEL-74. No message names a room or an ID number.** The database refuses it, also when somebody types it. Names of other guests cannot be checked by a computer: the page says so in one line.

**HOTEL-75. The Manager and the Owner change the texts.** Words in [brackets] are filled in. Messages use the full name, because the system does not know which part is the first name.

**HOTEL-76. SMS works when the hotel has its own SMS account and Corex connects it.** Text messages go one at a time, never to a whole list, so nobody empties the account by mistake.

**HOTEL-77. A night is sold when it is on a bill.** The reports count from the bills, not from the calendar. Tonight counts already for guests who are in the house and stay. Rooms under repair are not rooms that could be sold.

**HOTEL-78. The average price is before discounts and without late fees or money kept.** This is how hotels compare the figure they call ADR. "What was sold" shows discounts and fees on their own lines.

**HOTEL-79. Reports look at one year at most.** Every list downloads as PDF or Excel from the same table as on the screen, so the numbers always agree.

**HOTEL-80. "Taken off" is a report of its own.** It lists every discount and everything that was taken off a bill or a restaurant order, with who, why and who allowed it. This is where money disappears in most hotels.

**HOTEL-81. The Manager sees all reports, only the Owner sees Staff activity.** The log says in sentences who did what. ID numbers are never in it. A guest who asked to be forgotten has no name in it any more.

**HOTEL-82. The demo is one guesthouse with a real story.** Corex Guesthouse has 24 rooms, a top floor under repair, eleven weeks of guests, a full weekend with a wedding, a company that pays late and a bill nobody paid. The sample staff "lived" these weeks with the same buttons as a real hotel, so every number on every page adds up. All names are invented.

**HOTEL-83. In the Hotel demo people work on sample bookings but cannot cancel them.** They check guests in and out, move them, take money, approve and close the day. Names, notes and prices of the samples stay, and rooms, prices and settings are only shown. Their own bookings they can cancel.

**HOTEL-84. Nothing private stays in the Hotel demo.** A typed phone number becomes a made-up one, an e-mail is dropped, an ID number becomes the word SAMPLE and some letters. No page of the demo opens the phone or WhatsApp.

**HOTEL-85. The front desk of the demo cannot try the work without internet.** That needs a computer the Owner chose, and in the demo all visitors would share it. Show it in a real installation.

**HOTEL-86. The calendar shows half a day more on both sides.** A guest who leaves on the first day, or comes on the last one, was a very small bar. Now it is large enough to press.

**HOTEL-87. The hotel's prices, as you set them on 25 December 2026.** Managed $1,100 the first year, then $350 a year. By the month $75, and $150 setup. Handover $2,500 once, and maintenance after it $400 a year or $40 a month. I added one line of my own: the features a hotel chooses are "In your quote", as for the hospital. To change it: `apps/web/content/pricing.ts`; the page, the price list, the calculator and the search data follow. The demo buttons say "Ask for a demonstration" until the demo has its own address.

**HOTEL-88. An old dollar rate from a computer without internet does not count.** The rate must have been in force within the last three days before the money was taken. Otherwise the rate of now counts, and at the front desk the Manager sees it. Three days, because a long power cut or a weekend without internet happens.

**HOTEL-89. When the subscription has ended, the front desk computer stops working without internet.** Otherwise people would write down guests and payments that cannot be saved. Work from before stays on the computer and is sent when the system opens again. A guest can still cancel on the booking page.

**HOTEL-90. The hotel's tables, calendar and hall list have the dark heading you chose for every system.** Today is a white column in it.

---

## Corex Tools

Free QR codes, invoices, CVs and PDF tools (December 2026). The plan: [tools-plan.md](tools-plan.md).

**TOOLS-1. Work is saved at every letter, not after a short pause.** Closing the page right after typing loses nothing.

**TOOLS-2. On a phone the tools save without asking.** On a computer nothing is written until the person says "It is mine".

**TOOLS-3. Changing a computer from "mine" to "shared" removes what was saved, but the open page keeps it until it is closed.**

**TOOLS-4. A phone keeps only the tools its owner opened.** Loading all tools ahead would cost data.

**TOOLS-5. The browser is tested through a counter outside of it.** That way requests from hidden parts of a page are seen too.

**TOOLS-6. Our own small PDF writer makes the QR, invoice and CV files.** Preview, picture and PDF come from one list of drawing steps, so they cannot differ, and no large package has to be loaded. The two approved PDF packages are used only for files that people open themselves, and in our tests to read our files back.

**TOOLS-7. The letters in documents are cut-down copies of Inter, Plus Jakarta Sans and Source Serif.** Their free license asks for another name on a changed copy, so they are called Corex Sans, Display and Serif. They hold the letters of Kpelle, Bassa, Vai in Latin script and other African languages. Emoji and the Vai signs cannot be drawn; the page says which sign is left out.

**TOOLS-8. The QR tool offers six dark colors; yellow is no longer one of them.** The approved picture showed yellow only to explain the warning. Any color can still be chosen with "Own color", and the tool then says when cameras cannot read it.

**TOOLS-9. The finished code is scanned four times before "Next" works:** as it is, small and blurred, pale, and slightly turned. Colors also need a contrast of 4.5 to 1, because a program reads yellow on white better than a cheap phone does.

**TOOLS-10. The QR tool is on its own page, and each step has its own place behind "#" in the address** (`/qr#ready`). So the phone's Back button goes one step back. Nothing a person typed ever stands in the address.

**TOOLS-11. A tool loads its letters and the code reader right after the page is ready, not only after the first typing.** So a tool that was opened once really works without internet. It costs about 120 KB more on the first visit, within the agreed limit.

**TOOLS-12. The Wi-Fi password is saved only with a tick at "Keep the password".** Everything else in the QR form is saved while typing, as in the other tools.

**TOOLS-13. After "Next" a person sees the A4 poster first, as in the approved picture.** Table cards, picture and SVG are one tap away.

**TOOLS-14. A table card has no "how to scan" text.** The code and the title get that room, because a card is read from close by.

**TOOLS-15. When the number, address or kind of the code changes, a changed "Number or address" text on the poster goes back to the ready one.** So a poster never shows an old number next to a new code. A change of kind also puts the scanning texts back.

**TOOLS-16. "Half and half" has a warm yellow top until the person chooses an own background color.** The code itself always stands on white there.

**TOOLS-17. The download also waits when the squares of a code would be smaller than half a millimeter on paper.** Cheap cameras do not read finer ones. The page then offers the poster or another look.

**TOOLS-18. The front page names only the tools that are finished.** The page title for search engines too. Both grow with each tool.

**TOOLS-19. The codes and addresses are hashed with a key made from the database key that the server already has.** So there is no extra password for you to make and keep. If that key is ever changed, only the codes of the last 10 minutes stop working.

**TOOLS-20. Changing the email address needs a code sent to the new address.** So nobody can take over an address that is not theirs. If the new address already has an account, only the person who can read its mail is told.

**TOOLS-21. An empty news box never turns the news off for somebody who said yes before.** They end it on their account page or with the stop link in each email.

**TOOLS-22. The 90 days start again each time the person uses the tools with internet.** On a shared computer the sign-in ends with the browser, and after 12 hours at the latest.

**TOOLS-23. An account can be signed in on 20 phones or computers.** The oldest one is signed out when a new one comes.

**TOOLS-24. The email with the code has no name, no link and no picture.** Anybody can type a stranger's address, so nothing they typed is passed on. It also looks less like a trick, and spam filters like it better.

**TOOLS-25. The daily 60 codes are for everybody together, so one person with bad intentions could use them up in about 3 hours.** Then nobody can make a new account until the next day, but every tool and every download still works, and signed-in people notice nothing. A stricter limit for each visitor would block honest people, because many phones in Liberia share one internet address. To change it: tell Claude when you have a bigger email plan, and the 60 can go up.

**TOOLS-26. Signing out works at once, also without internet.** The phone forgets the person at once, and Corex's server hears about it at the next visit with internet. “Clear everything” signs out too.

**TOOLS-27. What was typed on the sign-up page is kept like any other work.** Many phones close a page while the person looks for the code in the email app. After opening it again, the page for the code is still there.

**TOOLS-28. The privacy page comes now and not at the end.** The sign-up page points to it, and Corex Tools can go online after this block.

**TOOLS-29. The email to people who did not use their account for 2 years goes out with Corex Admin's daily check, 10 a day at most.** It goes out only when emails to clients are switched on in Corex Admin. Until then nothing is sent and nobody is deleted for that reason.

**TOOLS-30. An amount that could mean two things is refused, never guessed.** “12,50” could be twelve and a half or one thousand two hundred fifty. “L$500” in an invoice in US dollars would be the wrong money. The box says so at once, and the invoice waits until it is clear. The largest amount is 999,999,999.99, with up to 100 items.

**TOOLS-31. The exchange rate is always “Liberian dollars for one US dollar”, in both directions.** That is how people say it. An invoice in LRD is divided by the rate, one in USD is multiplied.

**TOOLS-32. A second receipt for the same invoice asks only for what is still open.** Earlier receipts for that invoice are counted. A receipt in the other currency is not counted, because nobody wrote down the rate; the person types what is left.

**TOOLS-33. A saved invoice keeps the business details and the look of its day.** If the shop moves, old invoices keep the old address. Only the logo is always the newest one, because a copy in every document would fill the phone.

**TOOLS-34. Putting a backup back never deletes anything.** Missing documents come back. If the same document is in both places, the newer one stays. Business details and unfinished work that are here already stay as they are. The sign-in is not in the backup, so nobody can use the file to get into an account.

**TOOLS-35. Who has saved documents starts at their list, and a new person starts at the form.** An invoice goes into the list when its finished page opens. Later changes there are saved by themselves. A document that was only begun is offered again with “Go on”.

**TOOLS-36. A receipt that only took over the invoice and was never finished is not kept.** So going back and forth does not leave a receipt for money nobody received. As soon as somebody types something on it, it is kept.

**TOOLS-37. An amount never changes its currency by a tap.** When a receipt for a US dollar invoice is paid in Liberian dollars, the amount box is empty and waits for the real amount. The next invoice still starts in the currency of the last invoice.

**TOOLS-38. A document can be downloaded as a picture only when it has one page.** A longer one stays a PDF, so nobody sends half an invoice.

**TOOLS-39. Two receipts on one page are a choice of the receipt, and it is remembered.** The words “Customer copy” and “Shop copy” can be changed too.

**TOOLS-40. A number that is already used gets a note, but it is not refused.** Some people have their own reasons, for example a corrected invoice.

**TOOLS-41. The backup is a text file (.txt).** Phones do not let a web page hand a .json file to WhatsApp or email. The finished page reminds people of it once 5 documents have no backup.

**TOOLS-42. A saved document keeps its look when the look for new documents changes.** Changed titles count for all new documents, also after opening an old one.

**TOOLS-43. Only the name is a must on a CV.** Everything else is a tip ("Your phone number looks too short", "One line is long"), listed on the finished page with a tap to the right box. A year without work is mentioned kindly and only if two jobs show it.

**TOOLS-44. A CV that is a few lines too long for its page gets slightly smaller letters (4 or 8 percent)** if that saves a page. Otherwise nothing gets smaller. Longer than two pages gives a tip.

**TOOLS-45. The tenth part, "Your own section", is hidden at first.** At the last step a button offers it. All other parts can be hidden or moved too, and hidden parts keep their words.

**TOOLS-46. Parts without words never show on the CV,** so nobody has to hide them.

**TOOLS-47. Before anything is typed, the looks show an invented person, Mary Doe,** and the page says so. Nothing of her gets into the person's own CV.

**TOOLS-48. Three looks have their own order of parts:** Student, Skills first, and Driver and trades. Once somebody moves a part, their order counts in every look.

**TOOLS-49. Another look changes only what the person left as it was.** A color, letter style or heading style they chose themselves stays.

**TOOLS-50. The Word file has one column, without the photo.** It has the words, the order, the color and the heading style. Its letters are Arial, Calibri or Georgia, because every computer with Word has them.

**TOOLS-51. With a photo, the look "Initials" shows the photo** in place of the two letters.

**TOOLS-52. Two receipts on one page now show the address or phone of the customer too.** Before, it was left out without a word.

**TOOLS-53. In a PDF, the Corex line gets its own strip below the page.** The page becomes about 8 millimetres longer, so the line never covers anything. With a free account the page keeps its size.

**TOOLS-54. Every PDF with a lock counts as locked,** also one that opens without a password but forbids changes. Its maker decided that. Pictures of such a file are possible when printing is allowed.

**TOOLS-55. Filled boxes of a form stay visible but can no longer be typed in.** When a box cannot be taken over, the page says so and asks the person to compare.

**TOOLS-56. The new PDF leaves out what nobody sees:** scripts, links to other pages of the file, bookmarks and notes about the maker. Links to websites stay. A page that was deleted leaves nothing behind in the file.

**TOOLS-57. The limits count for all files of one job together:** 50 MB, 200 pages and 40 photos, as planned. Tested up to the limits in a computer browser that acts like a phone; a cheap phone still has to confirm it.

**TOOLS-58. The two PDF packages are 782 KB and 534 KB when they load** (planned: 780 and 520). The pages before that are smaller than planned, so the total stays below the limit. A PDF that does not bring its own letters loads up to 150 KB more, once.

**TOOLS-59. "PDF to pictures" asks what the pictures are for:** to send and read, or to print. JPG is chosen first, PNG is possible.

**TOOLS-60. Photos in the iPhone format HEIC** are refused with an explanation when the browser cannot open them. Opening them everywhere would need another outside package.

**TOOLS-61. "How it works" and the questions stand under each tool, only at its first step.** People who come from Google see the tool first and the explanation below it. While somebody works on a code, an invoice or a CV, it is out of the way; in the PDF jobs, which are one page, it stays at the bottom.

**TOOLS-62. Each of the five PDF jobs has its own title and three steps for Google,** because people search for "join PDF" by name. The questions stand on the PDF page.

**TOOLS-63. The website and the Business Hub show their links to the tools only after a switch is turned on.** It is one word in `apps/web/content/free-tools.ts` (`live`). Turn it on when tools.corexlr.com answers, so nobody meets a dead link.

**TOOLS-64. The pictures for WhatsApp are drawn from real results of the tools** with invented people, one for the front page and one for each tool.

**TOOLS-65. Main had taken number 0019 for its own database change, so the one for the accounts is now 0022.** The test address of the tools on Claude's machine is port 3022.

---

## Accounting & Finance

The plan with the open decisions, each with my suggestion, is in [finance-plan.md](finance-plan.md). Smaller decisions made while writing it:

**FINANCE-1. Finance gets its own tables for invoices, payments and settings of money.** The shared ones know only US and Liberian dollars. So the other products notice nothing. The old tables stay and can then only be read.

**FINANCE-2. Booking is done by the server, also for work done without internet.** The device shows a result at once, but the server books it again by its own rules, and that counts.

**FINANCE-3. Matching the bank needs the internet.** Lines of a bank account are not kept on phones and computers.

**FINANCE-4. Cancelling and credit notes need the internet.** Otherwise somebody could hide a payment for days while nobody sees it.

**FINANCE-5. Payroll as it is today stays in every package until release 3,** so that nothing disappears from the demo in between.

**FINANCE-6. Starting settings for taxes are a data file with a source and a date,** and they do nothing until the client confirmed them. A test searches the code for rates.

**FINANCE-7. The side menu is light and belongs to Finance alone.** You asked for a menu on the side. School, Clinic and Hotel have a dark one, so this one stays light, with its own look, and the shared menu of the other products does not change.

**FINANCE-8. Income tax on a salary starts with "each month alone".** The other way, "the year so far", is a setting. The accountant says which one Liberia asks for.

**FINANCE-9. Fingerprint or face uses what the phone's browser already offers,** so no new package is needed. Where a phone cannot do it, the password or PIN is asked.

**FINANCE-10. The totals of the point of sale must add up to the last cent,** otherwise the day is refused with the difference. A wrong day is easier to correct before it is booked.

**FINANCE-11. The books start on a date, and nothing can be entered before it.** What was there before comes in as starting balances. An entry can be at most one year ahead, which catches a wrong year.

**FINANCE-12. The first month of the business year can change until a month was closed.** Only the owner can change it. After that it would move figures of a year that is already reported.

**FINANCE-13. Gains and losses from exchange rates go to one account.** The accountant sees one figure for the year. The reports can split it later.

**FINANCE-14. The lines of an entry are not in the activity log.** An entry can never be changed or deleted, and it names the person, the time and the device. Copying every line into the log would double the size of the books for nothing.

**FINANCE-15. Every movement of money is one entry.** Money in, money out, transfers, payments of invoices and paid salaries are kept in one list. So a cash box can never show something else than the entries under it.

**FINANCE-16. A cancelled entry is one line, no longer two.** Before, cancelling added a second line called "reversal". Now the entry is marked as cancelled with the reason, and the books hold both sides. Old links to a reversal open the original.

**FINANCE-17. The income category belongs to the line of an invoice.** Before, it was chosen when the money came. Now an invoice counts under the right category from the day it is sent, and one invoice can have several categories.

**FINANCE-18. The reports of today stay as they are: money counts when it came in.** When an invoice is paid in parts, each part is spread over its lines, and the last part takes the rest, so every line ends at exactly its amount. The other way, counting an invoice when it is sent, comes with the new reports.

**FINANCE-19. A payment cannot be dated before its invoice.** Otherwise a customer would owe less than nothing for some days. Money that comes before the invoice is a deposit, which comes with the block for selling.

**FINANCE-20. Moving over checks itself and stops when one figure differs.** It compares each account for each day, each category for each month, each invoice, each receipt, the salaries and the photos. The result stays in the database.

**FINANCE-21. The rate for old figures that never had one.** Starting balances and unpaid invoices in another currency had no saved rate. They take the last rate saved before that day, else the first one after it, else the rate of the first entry. Without any rate the move stops and asks for one.

**FINANCE-22. A rate is asked the way people say it:** "How many LRD for 1 USD?". Entries that wait on a phone since before the change still go through with their old way.

**FINANCE-23. Lists show ten rows at a time, also inside a payroll or an invoice.** The totals under a list always count every row, and a PDF or Excel file holds everything. While somebody turns pages, new entries of others do not push rows to the next page: the list stays as it was when it was opened.

**FINANCE-24. The Owner and the Accountant can both change the view.** It changes the menu and the first page only, never what a person may do. The choice is remembered on the device for each role. Staff have one view.

**FINANCE-25. The Accountant's menu also has invoices, money in and out, and customers.** The mock-up left them out, but accountants can open them today and nothing may disappear.

**FINANCE-26. The menu shows only pages that are ready.** Bank, bills, projects and tax appear when their block is built. Until then the right side of the big card says what customers still owe, instead of what is left after the bills.

**FINANCE-27. Amounts keep "US$" and "L$".** A plain "$" would be unclear in a country that uses both dollars.

**FINANCE-28. Days are written with the month as a word:** 4 Oct 2026, and Oct 4, 2026 in the United States. So nobody reads the fourth of October as the tenth of April. Thousands and decimals follow the country.

**FINANCE-29. Money of a month counts when it enters or leaves the business.** Moving money between two own accounts, a starting balance and a new value of a currency are neither money in nor money out. A cancelled entry is taken out again.

**FINANCE-30. A choice above a list counts at once.** There is no "Filter" button any more.

**FINANCE-31. A new client's owner answers six questions first.** Kind of business, country, time zone, main currency, first month of the business year and the first day of the books. Until then nobody can enter anything.

**FINANCE-32. Money you give to staff is not a cost yet.** It is shown under "Money with staff" until receipts or change come back. If a receipt is higher than what they got, the page says what you owe them. People without a sign-in are written down by name.

**FINANCE-33. Moving money between two currencies keeps both amounts you counted.** The exchange rate comes out of them. A fee of the bank or mobile money is written down as a cost.

**FINANCE-34. Foreign money gets its new value at the end of each month.** One yellow box asks for the rate of the last day and books the difference. Open invoices in another currency are valued on the same day, and that part goes back the next day. If somebody adds an entry to such a month later, the difference corrects itself.

**FINANCE-35. Correcting an entry cancels the old one and saves a new one.** Both stay in the history and point to each other. Only the owner, an admin or the accountant can do it, and a reason is needed. If the month is closed, the new entry goes into the open month.

**FINANCE-36. Starting balances are booked once.** They come from a file or are typed in. Both sides must be equal to the cent, and what customers owe comes from the list of unpaid invoices. Old invoices keep their old numbers. They can be taken back as long as no old invoice was paid. What you owe suppliers comes with the bills (block F6).

**FINANCE-37. A file that is brought in is only read.** Excel and CSV, at most 3 MB and 2,000 rows. The rows are shown first and nothing is saved until you press the button. Rows that cannot be read are listed with the reason.

**FINANCE-38. A customer's statement leaves out what was cancelled on the same day.** For the customer it never happened. A later cancellation is shown.

**FINANCE-39. Only the owner allows a device to work without internet, and can block it.** Each device has its own letter, which is never used again. Its invoices are numbered INV-A-000001, those of the office INV-000042. A number can be missing after a crash, but it is never given twice.

**FINANCE-40. Work from a device is stored first and then booked, one after the other.** What cannot be booked, for example because the month is closed, waits with its reason. Nothing is lost silently.

**FINANCE-41. The copy of the books on a device is locked with a key and removed when you sign out.** The fingerprint or password in front of it comes with the second release. Until then this part stays switched off for clients.

**FINANCE-42. Staff see how to reach a customer, but not what the customer owes.** They also see only the entries they wrote down and only the money they hold themselves.

**FINANCE-43. A new name in the form for money becomes a customer or supplier.** If that name is there already, the same one is used.

**FINANCE-44. Tax is rounded once for each rate of an invoice.** The lines share it, so they always add up to the cent. "For every line" is a setting, because some accountants ask for it.

**FINANCE-45. An invoice uses the percentage of its own day.** A new percentage gets a first day. Older invoices never change.

**FINANCE-46. A discount belongs to a line, not to the whole invoice.** That way the tax and the sales figures are always right. Ten percent off everything is ten percent on each line.

**FINANCE-47. A finished invoice never changes.** A mistake is put right with a credit note, or the invoice is cancelled while nothing is paid. Both stay in the list with their numbers.

**FINANCE-48. A credit note first lowers what is still to pay.** What was paid already becomes credit of the customer. Money can only be given back from that credit, so nobody can give back more than there is.

**FINANCE-49. A deposit or a payment that is too high is kept as credit.** The form asks first. Credit is not income until it is used for an invoice.

**FINANCE-50. A payment in another currency is for one invoice at a time.** You write how much of the invoice it pays. For several invoices, write several payments.

**FINANCE-51. Every sent document keeps its look, its names and the ways to pay.** A new logo or a new bank account changes only new ones.

**FINANCE-52. New payment details need a second person.** The Owner writes them down and the accountant confirms them, because a wrong number sends the money of customers to somebody else. An Owner who works alone can switch this off, and that is written in the log.

**FINANCE-53. A document is sent with a private link.** The link is made only when you ask for it, ends after 90 days (a setting) and can be closed at any time. The server keeps only a fingerprint of it, so nobody can read the links from the database.

**FINANCE-54. "I have paid" on that page is only a message.** It books nothing. You look in your account first and write the payment down. "Opened" is counted only when the page is really shown, not when a chat makes a small picture of it.

**FINANCE-55. The Owner decides which staff may sell.** They write quotes and invoices and take payments. They cannot cancel, credit or give money back.

**FINANCE-56. The number of a tax office can be written on an invoice once.** With its QR code, if there is one. Sending invoices to a tax office by itself is not part of this.

**FINANCE-57. The Enter key saves an invoice for later.** Only the button "Finish and send" gives it its number.

**FINANCE-58. When saving fails, the form keeps everything you typed.** Before, a lost connection opened an error page and the words were gone. This was so in every form of Finance. The other products probably have the same fault, because they share the form. It is on the list for them.

**FINANCE-59. Two free fonts are part of the app,** so every PDF looks the same on every computer. Arabic, Amharic and Chinese letters are not in them, so names in those letters are not printed yet.

**FINANCE-60. In the demo the settings of selling can be tried but are not saved,** so no visitor sees the logo or the bank details of another one.

**FINANCE-61. The same bill cannot be saved twice.** The same number from the same supplier is refused, also when it is written "A-12" or "a 012". Without a number, the same amount within five days is asked about first.

**FINANCE-62. A bill for a closed month counts from today.** It keeps its own day on the paper. Closed months never change.

**FINANCE-63. Staff may write down bills when the Owner allows it, but only the office pays.** Credit, cancelling and money back stay with the office too.

**FINANCE-64. Customs and transport can point to the bill of the goods.** A line can be only tax, as on a paper from customs, and you say how much of a tax you may claim back. The rest is part of the cost.

**FINANCE-65. Reminders wait in a list until you choose otherwise.** Three ways: a list with the words ready (this is how it starts), emails that leave by themselves, or none. You change the days and the words in Settings.

**FINANCE-66. Nobody is flooded with reminders.** One rule reminds once for each invoice, only in the week after its day, and never within two days of another reminder. Somebody late since long ago gets one message, not five. A customer can be left out.

**FINANCE-67. At most 300 emails leave a day.** An email goes out in the name of the business, the answer goes to the business, the PDF is with it and a new private link. The service that sends them is Resend, which Corex already uses.

**FINANCE-68. WhatsApp is only written down as "opened".** Nobody can see whether the message was really sent. The secret link is not kept in that note.

**FINANCE-69. What repeats is counted from its first day.** An invoice of the 31st comes on the 28th of February and on the 31st again in March. More than a month late, for example after a long pause of the system, it waits as a draft. What was missed during a pause is not made.

**FINANCE-70. The daily work runs at 07:10 (time of Liberia).** It makes what repeats and sends what is due. The same work is also done when the office opens the first page, so nothing depends on that clock alone.

**FINANCE-71. A payment form knows from the account how it was paid.** You can still choose something else.

**FINANCE-72. An invoice or bill keeps the tax rule of its own day.** If a client changes from "tax counts on the day of the invoice" to "tax counts when it is paid", old invoices stay as they were.

To change it: nothing to set. Counting old invoices again would change returns that were handed in.

**FINANCE-73. Tax that counts on payment has the exchange rate of its invoice.** The payment only decides when it counts, not how much it is.

**FINANCE-74. Everyday money can hold a tax inside its amount.** Somebody writes down 113 with GST 13%, and 13 of it is tax. The amount can be changed to what the receipt says. If the tax cannot be claimed, choose "No tax".

**FINANCE-75. One tax can change its percentage and its name.** GST 13% becomes VAT 15% on a day, and it stays one tax with one account in the books.

**FINANCE-76. No tax counts before somebody said yes.** Liberia's percentages are offered with their sources and with what is not certain. The client ticks "I checked this" first. The percentages stand in one file only, and a test looks that nobody writes one somewhere else.

**FINANCE-77. A return is written down when its period is over.** The product shows the figures. The business hands the return in itself, then presses "I handed it in".

**FINANCE-78. What is booked after a return was handed in is never hidden.** The page says it. The client then chooses: it goes into the next return by itself, or into a correction of the old one. The old return keeps its figures.

**FINANCE-79. The first return begins no later than the first tax in the books.** Otherwise that tax would be in no return. Returns made on paper before can be written down one after the other. Sales without tax before the first return are in none.

**FINANCE-80. Money left over keeps the currency and value of its return.** It comes off the next return, or the client asks for it back. A difference by the exchange rate is a gain or a loss.

**FINANCE-81. A deposit has no tax until it is used on an invoice.** In some countries tax is due on the deposit already. This is in the questions for the accountant.

**FINANCE-82. Only the owner, an admin and the accountant see the tax page.** Staff can choose a tax when they write something down.

**FINANCE-83. Reports count an invoice when it is sent, and the client can change that.** Every report has the choice "when it is sent" or "when it is paid", and the settings say which one comes first. A business that moved over from the old Finance keeps "when it is paid", because its reports always counted that way.

**FINANCE-84. The balance sheet always counts invoices when they are sent.** Counted by payment, open invoices would be missing from what the business has. A new business year starts at zero by itself, and the profit of earlier years stands on one line.

**FINANCE-85. Every number in a report opens what makes it.** From the number to the entry, from the entry to the document. Quantities of products are only shown when invoices count as they are sent.

**FINANCE-86. A list in a report shows ten rows, its totals count every row.** Reports that are read as one page, such as profit and loss, are shown whole.

**FINANCE-87. Totals of other Corex systems come in through one address with one key.** The key is a setting on the server, at least 24 characters. Without it nothing is taken. The first time, the accountant says which account each name belongs to; until then the day waits.

**FINANCE-88. A day that was sent cannot be changed in silence.** The same day again changes nothing. Other figures are refused, unless the other system sends them as a correction. Then the first booking is taken back and both stay visible.

**FINANCE-89. What a shop sold on credit is one amount for each shop.** The names of those customers stay in the other system. The cost of goods is only booked if the client switches it on.

**FINANCE-90. The settings are pages now, not one long page.** Business, people, categories, currencies, documents, how customers pay, taxes, reminders and small rules. The list of currencies is the client's own choice.

**FINANCE-91. The office can write down loans and money of the owner in the everyday form.** Before, that needed an entry with debit and credit.

**FINANCE-92. Salaries only in currencies with as many decimals as the main one, until the new payroll (F17).** For example US and Liberian dollars together. The rules of payroll are the same as before; only the pages and the payslip look new.

**FINANCE-93. Only an Owner can make, change or stop another Owner.** An Admin still manages everybody else. Before, an Admin could make themselves an Owner. If a client loses their only Owner, Corex can help from the server.

To change it: this rule is in the Finance database only. School, Hospital, Church, Hotel and Loyalty have no such rule. Tell Claude if you want it there too.

**FINANCE-94. An exchange rate that is more than a fifth away from the latest one asks first.** Most of these are typed the wrong way round. After a tick it is saved; the rate stands on the document.

**FINANCE-95. Corex suggests what a line of the bank is, a person says yes.** One press takes all the sure ones. The client's own rules only suggest too, so a wrong rule never books anything by itself.

**FINANCE-96. A line of the bank is entered without tax.** Most of these lines are charges, salaries or payments of invoices. For a purchase with tax in it, enter the payment or the bill first, then match it.

**FINANCE-97. A finished month is kept as it is.** What it holds cannot be undone or cancelled in silence. Only the newest report can be taken back, with a reason, and the old one stays in the list. If the books and the bank were already apart before the first statement, that amount stands in every report with its reason.

**FINANCE-98. Only the office counts cash and matches the bank.** A difference in a cash box needs a reason and is entered at once under cash differences. Staff can count from block F11 on, when counting also works without internet.

**FINANCE-99. Statements come as Excel, CSV, OFX, CAMT or MT940, not as PDF.** Reading a PDF often gets an amount wrong. Nearly every bank gives one of the others when asked.

**FINANCE-100. No real bank is connected yet.** The place for it is built and tested with a bank that only exists on the test computer. Corex could only read lines there, never pay. Tell Claude when a client has a bank or a mobile money company that offers this.

**FINANCE-101. Closing a month closes all open months before it.** Each gets its own report. Who never closed a month starts with the last one that is over.

**FINANCE-102. A month can close with something open, but only with a reason.** The reason is kept with the figures. One thing has no exception: the exchange rate of the last day, because without it the figures are wrong. For older months that close with it, a reason is enough.

**FINANCE-103. Only the Owner opens a closed month, with the password once more.** It can only be the month closed last. It stays open to the end of the third day, then it closes by itself. After five wrong passwords you wait 15 minutes. The demo asks for no password.

**FINANCE-104. The figures before and after are both kept.** When a closed month changes, there is a new report beside the old one, with the difference of each account. Nobody can change or delete a report.

**FINANCE-105. A mistake in a closed month is corrected with the date of today.** Reports that were sent out stay true.

**FINANCE-106. Entries by hand are in the main currency only.** They cannot use bank, customers, suppliers or tax, because those have their own lists that would no longer agree. An entry for a bill that comes later can book itself back on the first of the next month.

**FINANCE-107. Entries for the end of a year wait for the Owner.** They are accepted until the following year is closed. A booked one is corrected only with another one. The Owner may approve an entry they wrote themselves, because many businesses have nobody else. Reports can be shown with and without these entries.

**FINANCE-108. The table "What would change" of the picture is left out.** Before a month is opened, nobody knows what will be changed. The report afterwards shows it exactly.

**FINANCE-109. The system checks every night that closed months are still the same.** If somebody changed them from outside the app, a red warning tells the Owner and the accountant to call Corex.

**FINANCE-110. The Owner allows each phone or computer that works without internet.** Somebody asks on the device, and the Owner answers under Settings, Devices. The Owner's own device is allowed at once. Any other browser works with internet as before, and there new money in and out can still be written down without it.

**FINANCE-111. The copy on a device is locked.** It opens with a finger or face, or with a word that only this device knows: 6 digits for staff, at least 12 characters for people who read reports. After ten wrong tries the copy is removed. What was not sent stays, locked for the same person.

**FINANCE-112. A copy stays 14 days without a contact.** The client can choose 1, 7, 14 or 30 days. A wrong clock on the phone changes nothing.

**FINANCE-113. Every device has its own invoice numbers,** for example INV-B-000001. A client who needs one series without gaps can choose that. Then only one device can finish invoices without internet, and invoices from the others get their number when they are sent.

**FINANCE-114. Nothing that was written down is refused for good.** What cannot be booked, for example because the month is closed, arrives and waits for the office. The person sees that.

**FINANCE-115. A lost device is closed by the Owner, with a reason.** It removes its copy as soon as it is online. If it still works but may not send any more, its work goes into a backup file. Only the business can open that file, and only the Owner can put it in. Putting it in twice books nothing twice.

**FINANCE-116. Some things always need the internet:** paying suppliers, payroll, closing a month, matching the bank, settings and cancelling. The page says why. Counting cash works, for the office.

**FINANCE-117. The PDF made without internet is a picture of the invoice.** It looks almost the same, but text in it cannot be copied. With internet the usual PDF is there.

**FINANCE-118. A client has room for 3 devices.** Corex sets the number. The demo has room for 500, because every visitor may try it.

**FINANCE-119. The office reads the whole books without internet:** every report except payroll, the journal, customers, suppliers, invoices, bills and the search. Every page says from when the books are. Staff find only names, what they may sell and what they wrote themselves.

**FINANCE-120. Some details stay with the internet:** the lines of old invoices, notes about a customer, credits, and what each person earns. The amounts, days and payments are there.

**FINANCE-121. What waits on a device counts in its reports at once,** and the page says how many entries that are. When somebody counts an invoice only when it is paid, a payment that waits counts after it is sent.

**FINANCE-122. "Needs attention" is for the office.** They correct the day, the number or the account and book it, or leave it out with a reason. Both stay in the list with the name. Staff see their own work there and cannot decide.

**FINANCE-123. A second payment for a paid invoice is booked, and the office is asked if it was the same one.** The money came in, so it belongs in the books. If it was the same payment, one press takes it back.

**FINANCE-124. When two people change the same field, the first one counts.** The second value is kept with the name, and one press uses it. Changes in different fields both count.

**FINANCE-125. When two people change the same draft, both versions stay.** The first is the draft, the other one stands beside it. Whoever opens the other one and saves it replaces the draft.

### Finance: packages, the outside accountant, the history

**FINANCE-126. A client has the Business package until Corex sets another one.** So nobody loses a part they use today. Payroll belongs to Business and NGO. Everything else that is there today is in every package.

**FINANCE-127. A smaller package takes nothing away.** What belongs to the larger one can be read and exported, but not added to. A payroll that was approved before can still be paid, because people wait for that money.

**FINANCE-128. The Owner can hide a part nobody uses.** It leaves the menu for everybody and comes back with one press. Payroll cannot be hidden while a salary is still owed.

**FINANCE-129. An outside accountant reads until a last day.** The Owner or an Admin chooses it, at most two years ahead. Without a choice it is 30 days. After that day they cannot open anything. They have no second role, change nothing, and cannot keep the books on a device.

**FINANCE-130. An outside accountant does not see what single people earn, unless the Owner shows it.** They see what each payroll comes to. In a month with only one employee that total is the salary of this person.

**FINANCE-131. Files that leave are written down:** every report, statement of a customer, payslip and the whole journal, with the person, the time and the days in it. A single invoice or receipt is not, because staff print them all day.

**FINANCE-132. The Owner, an Admin and the outside accountant see "Who did what".** The accountant and staff do not, because the list is there to check them too. Steps that only follow from another one are left out, for example the new balance of an invoice after a payment. Signing in is behind its own choice.

**FINANCE-133. In the demo a visitor can look at another package on their own screen.** NGO appears there when its own part is built (release 4).

**FINANCE-134. The whole journal can be taken out as an Excel file,** with every line, its account, the person and the time of saving. An outside accountant asks for it first.

**FINANCE-135. A PDF of a report holds up to 2,000 lines, an Excel file up to 100,000.** A longer one says so and offers Excel or fewer days. Nobody reads 60 pages of lines, and a slow server would give up before the file is ready.

### Finance: paying suppliers and salaries

**FINANCE-136. A payment run pays from one account and only in its currency.** A dollar bill is not paid from a Liberian dollar account in a run, because nobody knows the rate before the bank has paid. That payment is written down by hand, as before.

**FINANCE-137. The Owner and Admins approve payments.** An accountant may approve only when the Owner allows it, and never a run they prepared or changed themselves. The approval asks for the password again and counts for exactly the list that was seen.

**FINANCE-138. A business with one person can switch the second person off.** It is the same switch as for the payment details that customers see. The run then says that one person approved it, and new payment details still show a warning.

**FINANCE-139. New payment details of a supplier or an employee wait for a second person.** Until then the old ones stay in use. Removing details needs nobody else, because nothing can be stolen that way. The history shows every number that was ever used.

**FINANCE-140. The account numbers of employees that are in the system today wait for one look.** After the update the Owner confirms them once, in one list. Payslips and paying by hand work as before.

**FINANCE-141. A salary is paid as a whole, a bill can be paid in part.** The salaries of one step are one entry in the books without names, so that nobody reads single salaries in the journal.

**FINANCE-142. A bill or salary that is in a run can only be paid there.** Anywhere else the system says in which run it is. When the run is stopped or the payment failed, it is open again.

**FINANCE-143. The client chooses the columns of the file for their bank,** as Excel or CSV. Every bank asks for something else, and no bank in Liberia publishes its columns. Account numbers are written as text, so that no zero is lost.

**FINANCE-144. The system warns before a file is downloaded a second time, and before a run is stopped or changed after a download.** The bank does not know that it has seen the file already.

**FINANCE-145. Cash can be paid with a run too.** It needs no payment details and no reference.

**FINANCE-146. No payment company is connected.** The place for one is built and tested with a pretend company. While a payment is on its way there, nobody can mark it by hand; only the answer of the company counts. A real company needs a contract, costs money and needs your yes.

**FINANCE-147. A run holds up to 500 payments.** A bigger list is split into two runs.

**FINANCE-148. Approving a payroll books the cost and every debt, on the last day of its month.** Staff, the tax office, social security and pensions each have an open amount, and paying makes it smaller. If that month is closed already, it is booked today. Payrolls that were approved before this change stay as they were booked.

**FINANCE-149. Taxes on salaries are settings, and nothing counts by itself.** For Liberia the figures we found are offered with their sources. Somebody has to tick that they looked at them, and an accountant has to confirm them.

**FINANCE-150. The Liberian income tax starts as a twelfth of the yearly table for each month alone.** The other way, the year so far less what was kept back before, is one choice in the same form. The two differ when somebody starts in June, gets a bonus or leaves. This is a question for the accountant.

**FINANCE-151. Social security of Liberia has no last day.** The sources say "at the end of every month" and name no day. A client can enter one. Income tax has day 10, as most sources say.

**FINANCE-152. The rate of a payroll is the last saved one before payday, or one typed by hand.** The rate, its day and where it came from stay on the payslip.

**FINANCE-153. The Owner approves exactly what was on the screen.** If a salary changed since then, the system works it out again and asks to look once more.

**FINANCE-154. The Owner can take an approved payroll back while nothing of it is paid.** A reason is asked for, and what was booked is booked back. After the first payment, a mistake is corrected in the next month.

**FINANCE-155. A rate that was used in an approved payroll never changes.** A new one starts in a later month, and the old payslips stay as they are.

**FINANCE-156. An advance is given in the currency of the salary.** Each payslip takes back the agreed part, never more than is left of the advance or of the pay. When somebody leaves with an open advance, the system says so and does not take all of it from the last payslip.

**FINANCE-157. A deduction belongs to somebody else until paid, unless you say the business keeps it.** So a pension shows up under "To hand over". A deduction for something broken can be marked as kept, and then salaries simply cost less.

**FINANCE-158. The journal and the list of money never name who got an advance.** They say "advance or loan". Only people who may see salaries see the name.

**FINANCE-159. Only the Owner sets the limit for large expenses, and there is none at the start.** Above it, an Owner or Admin who did not ask has to agree. The Owner can allow accountants to agree too. A business with one person agrees alone, and the page says so.

**FINANCE-160. An expense in parts counts as one.** Parts on the same day to the same supplier, or by the same person for the same category, are added up. The limit also counts for a line of the bank, a payment to a supplier, a refund, an advance, and what a phone wrote down without internet. Money in another currency counts at whichever makes it largest, the typed rate or a saved one of the last 30 days, so a false rate cannot make an expense look small.

**FINANCE-161. When somebody agrees, it is booked at once, on the day that was asked for.** If that month was closed since then, it gets the date of today, and the page says so before. Money that goes out through a payment run is not asked twice: two people agreed to it already.

**FINANCE-162. Tax kept back from a supplier starts when you pay, not when the bill comes.** The bill is then paid in full, the supplier gets the rest, and you owe the tax to the tax office. A supplier can have a usual tax, so nobody forgets it.

**FINANCE-163. The kinds of tax kept back in Liberia are offered, and none of them counts before you add it.** They come from one public source, looked up on 30 December 2026. No last day was found, so the system asks for it. The demo uses day 15 as an example.

**FINANCE-164. Tax kept back is handed over as a whole month.** One payment for each kind of tax, so the list for the tax office and the payment always agree.

**FINANCE-165. A cost for several months counts its part on the first day of each month.** Only for profit on invoices: when you count money as it is paid, the whole cost stays on the day you paid. What is left can be ended early, with a reason.

**FINANCE-166. A cost without a bill yet can count now, and goes back by itself on the first day of the next month.** Then the real bill takes its place, and nothing counts twice.

**FINANCE-167. A budget can be changed at any time.** It is a plan and books nothing. It can start from the year before, a little more or less, and categories that already have a plan stay as they are.

**FINANCE-168. The forecast leaves late invoices out until you say after how many days they are usually paid.** Next salaries are taken as high as the last ones. Money that staff hold is not counted.

**FINANCE-169. "Sales tax" in the menu is now "Taxes".** It holds the sales tax and the tax kept back from suppliers.

**FINANCE-170. All of this belongs to the package Business.** A client with Basic does not see it. If they had it before, they can still read it.

**FINANCE-171. A project and a branch are labels on an amount.** Every line of an invoice, a bill or an expense can have one of each. They never change a total: all projects together, with what has none, are the whole business. A quote has none; the invoice made from it can have one.

**FINANCE-172. Departments stand under a branch.** The figures of a branch hold those of its departments. The report shows both, with "of which" before a department, so nobody counts them twice.

**FINANCE-173. A label can be chosen again later, while the month is open.** It then counts for the whole document, also for what was paid of it. The page shows who changed it and what stood there before.

**FINANCE-174. A salary counts for the branch of the person.** It is shared over projects only when you fill in the hours of a normal month for that person. Without that number the system would have to guess.

**FINANCE-175. Somebody can be paid by the hour.** Only approved hours are paid, each of them once. Hours that are approved late go into the next payroll. Overtime at a higher price is not worked out by itself: add it as an allowance or a bonus.

**FINANCE-176. Staff see and write only their own hours.** The Owner says on the page of the employee who signs in as whom. What the office writes down for somebody else is approved at once. Nobody approves their own hours, except the Owner.

**FINANCE-177. An invoice from hours is a draft first.** One line for all hours, for each person or for each day. The same hours cannot go on a second invoice. Cancelling the invoice frees them, a credit note does not.

**FINANCE-178. An accountant and an auditor see what the salaries of a branch or project come to.** For a project where one person works, that says something about their pay. An auditor sees salaries of single people only if you allow it.

**FINANCE-179. Hours can be written down without internet, the reports by project and branch need it.** Projects and branches can be chosen on every form without internet.

**FINANCE-180. A connected shop can belong to a branch.** Its days count for that branch from then on. Days that are booked already stay as they are.

**FINANCE-181. Stock and orders are one part of the package Business.** The Owner ticks "Count how many there are" on an item of the price list. An item without that tick stays a cost when it is bought, as before.

**FINANCE-182. The cost of goods counts on the day of the sale.** This is so for both ways to look at profit, also when you count money as it is paid. Buying goods is then never a cost, only selling them is.

**FINANCE-183. The cost of an item is its average.** Each purchase changes the average, in the order things happened. A bill that is written down late puts the later sales right by itself. When their month is closed, the correction goes into the open month.

**FINANCE-184. You can sell more than the list says is there.** The form warns, and the sale goes through, because deliveries are often written down late. When the goods arrive, the cost of that sale is put right. Closing a month with goods below zero asks for a reason.

**FINANCE-185. Goods that come before their bill are stock at once.** They count at the price of the order. When the bill comes with another price, the difference is put right. Until then it stands as a debt called "Goods without a bill yet".

**FINANCE-186. Freight and customs on a bill are shared over the goods of that bill,** by what each of them is worth. A lamp that costs three times as much gets three times as much of the freight.

**FINANCE-187. What is missing in a count is a cost of its own.** It stands in the profit and loss as "Goods lost or found when counting", so nobody has to look for it.

**FINANCE-188. Staff can count, take in deliveries and see what is there, if you allow it.** They do not see what goods cost or the orders, because an order shows prices. Somebody who may also write bills sees the prices on those bills.

**FINANCE-189. An order is a paper for the supplier and books nothing.** Its number starts with PO, and you can choose the next number. "Order what is low" fills in what is missing up to twice the low number, and you can change every line.

**FINANCE-190. A credit note asks if the goods came back.** The tick is set at the start. Take it away when they are broken or stay with the customer.

**FINANCE-191. Counting works without internet, the list and the report of stock need it.** An invoice made without internet takes its goods when it arrives. Until then the profit on that device does not know what they cost.

**FINANCE-192. A client who moves to a smaller package keeps the numbers right.** The pages can only be read then, but every sale and bill still changes the stock behind them.

### What the business owns, and loans (F19)

**FINANCE-193. Something to keep is bought first and put on the list after.** The bill or the payment brings it into the books. It then waits on the page "What you own" until somebody says what it is and how long it is used. So the list can never say more than the books.

**FINANCE-194. Value is lost in equal parts, one on the last day of each month.** The month it was bought counts in full, the month it is sold does not count. Other ways to count are left out. An accountant can still write them by hand.

**FINANCE-195. Nobody chooses the years for the client.** The form starts with 5 years and says what many businesses take. The tax office may ask for other years, so their accountant decides.

**FINANCE-196. A closed month stays closed.** When something is put on the list late, the parts of closed months count together today.

**FINANCE-197. A new plan never changes what was counted.** Whoever changes the years or the value at the end shares the rest over the months to come.

**FINANCE-198. A sale shows profit or loss in one line.** What it brought and what it was still worth meet in the category "Vehicles and equipment sold". The money can come at once, later, or with an invoice.

**FINANCE-199. Land and anything else that keeps its value can be on the list too.** It just loses nothing.

**FINANCE-200. Four ways to pay a loan back.** The same amount each time, the same part of the loan each time, interest on the whole loan until the end, or only interest and the loan at the end. Every month or every week. Interest is for a year, and a month is a twelfth of it.

**FINANCE-201. The figure of the lender wins.** A bank may count single days. So the interest of a payment can be typed, and the last payment takes the difference. The loan always ends at zero.

**FINANCE-202. After an extra payment the client chooses.** Either the loan ends earlier, or each payment gets smaller. Nobody choosing means it ends earlier.

**FINANCE-203. Interest counts on the day it is paid.** Interest that is not paid at the end of a month is not booked by itself. For most small loans the difference is small. The accountant can write it by hand for the end of the year.

**FINANCE-204. A large loan payment needs a second person too.** The limit for large expenses counts here, as for every other payment.

**FINANCE-205. Money the business lends to others is left out.** Only advances and loans to staff are in payroll. Everybody else is an invoice or an entry by hand for now.

**FINANCE-206. A client who moves to a smaller package keeps paying loans.** Value goes on being lost by itself, and a loan that runs can still be paid. Only new ones need the bigger package.

**FINANCE-207. A transfer that costs a lot waits for a second person too.** The fee counts, and so does money that is worth less when it arrives. The limit is the one for large expenses. To change it: remove the rule `dear_transfer` in the database.

**FINANCE-208. Every exchange rate that was saved is remembered for the limit.** Otherwise somebody could change the rate first and then spend much more than allowed. Only an Owner or Admin who corrects a rate makes the wrong one forgotten. A typing mistake of the accountant can therefore ask for a second person until the Owner puts it right.

**FINANCE-209. Tax and salaries are not paid at a rate that is far from the saved ones.** They need no second person, so a false rate is refused: more than a tenth above what is owed, and by more than the limit.

**FINANCE-210. Payments to two suppliers on one day are two expenses.** Only payments to the same supplier count together. For money out by hand it stays as in FINANCE-160: the same person and the same category on one day is one expense.

**FINANCE-211. The exchange difference of a loan stands with the loan in the cash flow.** Before, it stood under the daily business. The total is the same.

**FINANCE-212. A very late purchase books new costs once for each day.** Normally each sale gets its own entry when its cost changes. When more than 200 sales change at once, one entry for each day is made, or the bill could not be saved in time. If such a sale gets another project later, the part of its cost in these entries stays where it was.

**FINANCE-213. A grant hangs on projects.** An expense, a bill, hours or a salary names its project, and the project belongs to a grant. So staff choose one thing, not two. A new grant gets a project with its own name. To change it: a grant can have several projects.

**FINANCE-214. A donor is a customer.** Donors stand in the list of customers and suppliers, so there is one list of people. Nothing is invoiced to them.

**FINANCE-215. A grant counts as income as it is spent.** This is how most donors and auditors want it: money that came and is not spent is not income yet. On the form of each grant the office can choose "When the money comes" instead. It cannot change once something is booked. Please let an accountant confirm this for each NGO.

**FINANCE-216. Equipment bought for a grant is a cost at once.** It stands in the donor report on the day it was bought. An NGO that wants it on its list of what it owns uses the category for equipment as before.

**FINANCE-217. What a grant pays from the common money is kept apart inside the books.** An account called "Between grants and own money" does this. It is always zero in total and nobody has to look at it.

**FINANCE-218. A cost finds its budget line by its category.** Nobody chooses a line. A category belongs to one line only, and one line may take everything else. What fits nowhere is shown as "In no budget line".

**FINANCE-219. Using money with a purpose for something else is allowed until there is enough own money again.** Only the Owner can allow it, and writes down why. Everybody else is stopped, and told what to do. The permission ends by itself. The checklist for closing a month shows it.

**FINANCE-220. Work without internet is never lost because of a purpose.** If it would use such money, it waits on the page for things to look at until a person decides.

**FINANCE-221. A bill that is divided over grants and partly paid cannot get another way of dividing.** It has to be cancelled and written down again, or put on one project.

**FINANCE-222. Only the Owner gives money back to a donor.** It is booked at once, also above the limit for large expenses, and never more than what is left of the grant.

**FINANCE-223. A salary can belong to a project or to a shared cost.** Hours written down for another project go there, the rest goes where the person belongs.

**FINANCE-224. NGOs see other names.** Statement of activities, statement of financial position and statement of cash flows, "Left over" and not "Profit", "Own funds" and not "Owner". It follows what the business said it is at the start.

**FINANCE-225. Income of a grant under another category is shown, not guessed.** If somebody writes the money of a donor under Sales, the page of the grant says so and names the right category.

**FINANCE-226. The demo starts with the package Business.** A visitor who chooses NGO sees the grants and the names NGOs use. It is the same trading company: it runs a course for young electricians that a made-up donor pays.

**FINANCE-227. A cost cannot be moved to the own money when there is not enough of it.** Otherwise somebody could say "it is for the grant", spend it, and change that afterwards. The Owner can allow it first. Cancelling income that never came is always possible, because the books have to be true. Then the first page and the checklist of the month say how much of the money of grants is missing.

**FINANCE-228. Nothing changes in Corex Admin.** The package of a client is set with a command, as for hospitals and hotels. The prices are rows in the price list that you write there. The name on Corex's own invoices stays Financial Management until you say yes to the new name. To change it: one small migration in Admin.

**FINANCE-229. No dark colors.** The plan said "only if time is left". The three sheet colors carry meaning and would all have to be chosen and tested again. Better after the first clients asked for it.

## What Claude always leaves to you

- Spending money
- Your passwords and keys
- Messages to real people
- Deleting real client data
- Prices and contracts

These wait in [your to-do list](owner-todo.md) and do not stop other work.

---

## For developers

What you decided yourself is in [the School upgrade](school-upgrade.md). Technical notes are in [`PROGRESS.md`](../PROGRESS.md) under these numbers:

- **Major:** M-2 and M-3: D100. M-4: D103. M-5: D102, D115. M-6: D104. M-7: D108. M-8: D118. M-9: D119. M-10: D120. M-11: D121. M-12: D123. M-13 to M-15: D124. M-16: D127. M-22 to M-26: D142. M-27: D160. M-28 and M-29: D162.
- **Minor:** 1 and 2: D99. 3: D105. 4: D116. 5 and 9: D122. 7: D104. 8: D103. 10: D113. 11: D106. 12: D111. 13: D112. 14: D110. 15: D114. 16: D100. 17: D107. 18: D109. 19: D117. 20 to 35: D124. 36 to 40: D125. 41 to 45: D126. 46 to 48: D127. 71 to 78: D134. 79 to 86: D135. 87 to 92: D136. 93 to 98: D137. 99 to 104: D138. 105 to 107: D139. 108 to 110: D140. 111: D141. 112 to 117: D143. 118 to 125: D144. 126 to 137: D145. 138 to 146: D146. 147 to 156: D147. 157 to 167: D148. 168 to 177: D149. 178 to 186: D150. 187 to 195: D151. 196 to 203: D152. 204 to 209: D153. 210 and 211: D154. 212 and 213: D155. 214 to 230: D160. 231 to 246: D162. 247 to 251: D161. 252 to 254: D163.
