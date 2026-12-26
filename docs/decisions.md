# Decisions Claude made for you

**26 major** and **213 minor** decisions, from the School demo work, the release that followed it, Corex Loyalty, Corex Church, the hospital and clinic upgrade and the new sidebar.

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

- **Decision:** Corex Admin keeps its yearly renewals. For a Loyalty client on $45 a month, you make each invoice yourself in Corex Admin.
- **Why:** automatic monthly invoices change how Corex bills every client. That deserves its own careful piece of work, and there is no monthly client yet.
- **To change it:** tell Claude when the first monthly client is close, and it will add monthly renewals.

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

---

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

- **Major:** M-2 and M-3: D100. M-4: D103. M-5: D102, D115. M-6: D104. M-7: D108. M-8: D118. M-9: D119. M-10: D120. M-11: D121. M-12: D123. M-13 to M-15: D124. M-16: D127. M-22 to M-26: D142.
- **Minor:** 1 and 2: D99. 3: D105. 4: D116. 5 and 9: D122. 7: D104. 8: D103. 10: D113. 11: D106. 12: D111. 13: D112. 14: D110. 15: D114. 16: D100. 17: D107. 18: D109. 19: D117. 20 to 35: D124. 36 to 40: D125. 41 to 45: D126. 46 to 48: D127. 71 to 78: D134. 79 to 86: D135. 87 to 92: D136. 93 to 98: D137. 99 to 104: D138. 105 to 107: D139. 108 to 110: D140. 111: D141. 112 to 117: D143. 118 to 125: D144. 126 to 137: D145. 138 to 146: D146. 147 to 156: D147. 157 to 167: D148. 168 to 177: D149. 178 to 186: D150. 187 to 195: D151. 196 to 203: D152. 204 to 209: D153. 210 and 211: D154. 212 and 213: D155.
