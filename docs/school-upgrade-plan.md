# School demo upgrade: the plan

Written and **approved by the owner on 23 December 2026**, the changes in Section 5 and the new
menu items included. Built: S1 to S9, audit included.
Goals and decisions are in `docs/school-upgrade.md`. The mock-ups (26 screens) are on the
owner's private canvas.

The work is nine blocks for Claude, S1 to S9, then one final stage with everything the owner
has to do. Nothing in S1 to S9 needs the owner.

## 1. What changes for each role (High School demo)

| Role              | Can do                                                                             | Can only look at          | Does not see         |
| ----------------- | ---------------------------------------------------------------------------------- | ------------------------- | -------------------- |
| **Admin**         | Staff accounts, settings, students, classes, timetable, calendar, activity history | Grades, fees and payments |                      |
| **Principal**     | Approve grades or send them back, add remarks, calendar, announcements             | Students, fees, payments  | Settings, activity   |
| **Registrar**     | Admissions, students, guardians, classes, timetable, calendar, promotions          | Grades                    | Fees and payments    |
| **Teacher**       | Attendance and grades for their own classes, remarks for their homeroom            | Timetable, calendar       | Other classes, money |
| **Finance Admin** | Fees, invoices, payments: record **and** confirm                                   | Students                  | Grades               |
| **Parent**        |                                                                                    | Their own children        | Everyone else        |
| **Student**       |                                                                                    | Their own record          | Everyone else        |

"Admin" is the name shown for today's Super Admin. The College demo keeps its names and rules.
The drawings show balances to the Registrar in the student list and profile. Following the
table above, only the Finance Admin, Admin and Principal (and the family) will see them.

## 2. The menu

Checked against the other product's menu that the owner sent.

### Add now

| Item           | Why                                                                                                                                                                              | Cost   |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **Calendar**   | Every school runs on dates: exams, PTA, holidays. Fills "Coming up" on every dashboard                                                                                           | Small  |
| **Timetable**  | The first thing teachers and students ask for. Typed in by the school, with a warning when a teacher is in two places. It does not write itself (SPEC Section 13 rules that out) | Medium |
| **Guardians**  | The data exists but there is no page. One place to find a parent, their children and their phone                                                                                 | Small  |
| **Staff**      | A list of who works here and which classes they teach, from what is already stored                                                                                               | Small  |
| **Payments**   | Its own page, because payments now wait for a check                                                                                                                              | In S7  |
| **Admissions** | Its own page, with admissions that were started and not finished                                                                                                                 | In S5  |
| **Activity**   | "Audit history": who changed what. Already recorded, never shown. A strong selling point                                                                                         | Small  |

### Already covered

| Their item                               | Ours                                        |
| ---------------------------------------- | ------------------------------------------- |
| Assessments and Results, Gradebook       | **Grades**, one page instead of two         |
| Promotion and Graduation, Year-end       | **Promotions**                              |
| Fees and Invoices, Finance Setup         | **Fees**                                    |
| Payments and Receipts                    | **Payments**                                |
| Financial Reports                        | **Reports**                                 |
| Communication                            | **Announcements**, plus the WhatsApp button |
| Documents                                | A tab on the student's profile              |
| Dashboard, Attendance, Reports, Settings | The same                                    |

### Not now

| Item                  | Why not                                                              |
| --------------------- | -------------------------------------------------------------------- |
| Imports, Setup guide  | Useful for a real client on day one, not for a visitor. Next in line |
| Expenses              | This is Corex Finance. Better to sell the two together               |
| Library               | Ruled out for this version in SPEC Section 13                        |
| Transport, Inventory  | Each is a product of its own; few schools choose software for them   |
| Welfare               | Private notes on children need strict rules first                    |
| Teaching and Learning | Online classes and assignments, ruled out in SPEC Section 13         |
| Schedules             | Calendar and Timetable already do this                               |

The menu is grouped as People, Teaching, Money and School, and shows only what a role can open.

## 3. The sample school

15 levels, 30 classes, **1,008 students**, no two levels the same size:

| Level   | Class A | Class B |     | Level    | Class A | Class B |
| ------- | ------- | ------- | --- | -------- | ------- | ------- |
| ABC     | 31      | 28      |     | Grade 6  | 34      | 33      |
| K-I     | 30      | 27      |     | Grade 7  | 42      | 40      |
| K-II    | 29      | 29      |     | Grade 8  | 40      | 38      |
| Grade 1 | 39      | 37      |     | Grade 9  | 37      | 36      |
| Grade 2 | 38      | 36      |     | Grade 10 | 38      | 23      |
| Grade 3 | 37      | 35      |     | Grade 11 | 22      | 34      |
| Grade 4 | 36      | 35      |     | Grade 12 | 29      | 26      |
| Grade 5 | 35      | 34      |     |          |         |         |

- 38 teachers. Kindergarten and Grades 1 to 6 have a class teacher for every subject; Grades 7
  to 12 have subject teachers.
- About 24 grade sheets waiting for the Principal, 1 sent back with a reason, and about 40
  payments waiting for a check, so the lists do not run empty when several people try the
  demo on the same day.
- Most families paid up or nearly so (today 339 of 360 students owe money, which looks like a
  school in trouble).
- Built on 23 December: the rebuild takes 11 seconds on the development machine and the data
  47 MB; the slowest page answers in about 0.2 seconds.

## 4. Things found while planning

1. **Signing out of a demo signs out everyone else using the same role.** Tested and
   confirmed. Everybody shares one account per role, and sign-out ends all its sessions. It
   happens on the live demos today, and a role switcher would make it constant. Fixed in S1:
   in the demos, signing out or switching ends only that visitor's own session.
2. **With 1,000 students some totals would silently be wrong**, because the database hands out
   at most 1,000 rows at a time. Pages that add things up will let the database do the adding.
   Every list and total is checked in S3.
3. **Grade boxes are cut off on phones**, parents are shown staff tasks in "Things to try", and
   the student list has an empty "Program" column. Fixed in S1, S5 and S6.

## 5. Changes that need the owner's yes

Approving the plan approves these. They touch money, grades, sign-in or the database.

| #   | Change                                                                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Y1  | **Grades:** when the Principal approves, grades are final and families see them at once. Only the Principal can approve, send back or reopen, always with a reason for the last two. The Registrar and Admin can look                                            |
| Y2  | **Money:** only the Finance Admin can change fees, invoices and payments. Admin and Principal can look. Today the Admin can also record payments                                                                                                                 |
| Y3  | **Payments:** mobile money and bank transfers wait. The balance and the receipt change only on confirm. A reference used before is refused. Rejecting needs a reason                                                                                             |
| Y4  | **Demo sign-in limit:** from 10 to 40 per internet address every 15 minutes, counting role switches. Many phones in Liberia share one address, and the demo password is public, so the limit only protects against overload. Real clients keep the normal limits |
| Y5  | **Demo sign-out** ends only that visitor's session (Section 4, item 1). Real clients keep today's behavior                                                                                                                                                       |
| Y6  | **New tables and columns** (Section 6), including the Calendar and the Timetable, which are not in SPEC.md                                                                                                                                                       |

Y1, Y2 and Y3 are switched on per school in its settings, so a stricter or simpler school can
have it differently later. They are off for College.

## 6. Database

One new file, `packages/db/school/migrations/0005_school_upgrade.sql`. It also reaches the
College database, where it adds tables that stay empty and changes nothing else. The shared
billing tables are used by Clinic and Finance too, so they are not touched.

| New                                 | Holds                                                                                                      |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `payment_checks`                    | Payments waiting for a check: invoice, amount, method, reference, state, reason, who and when              |
| `calendar_events`                   | Title, dates, time, kind, note                                                                             |
| `school_periods`, `timetable_slots` | Lesson times, and which subject a class has when. One lesson per class and one class per teacher at a time |
| `admission_drafts`                  | An admission that was started; deleted when finished                                                       |
| `student_papers`                    | Which papers the school received (birth certificate, last report card). No files yet                       |
| `report_remarks`                    | The class teacher's and the Principal's remarks for a semester                                             |
| Columns on `students`               | Nationality, previous school and grade, emergency contact                                                  |
| Columns on `guardians`              | WhatsApp number                                                                                            |
| Column on `period_scores`           | The reason a grade sheet was sent back                                                                     |

- The word "bursar" stays inside the database; people see "Finance Admin". `principal` is a new
  role value.
- New functions: approve and publish, send back, reopen; submit, confirm and reject a payment;
  admit with several guardians. The summary totals for dashboards come with the larger sample
  school (S3), in their own migration.
- Every new table gets access rules, the activity log and the demo protection.
- Confirming a payment locks it first, so two people clicking at once give one receipt.

## 7. The blocks

Each block ends with all tests green, screens checked on computer and phone, the documents
updated, and one commit on the branch.

### S1. Trying a demo (all four demos)

- "Try the demo" opens the login page; the general button asks School, Clinic or Finance
  first. School opens High School; the product page keeps a College link.
- One click on a role signs in. A switcher in the top bar changes role on every page. It only
  exists when the demo setting is on, only accepts the listed demo accounts, and warns when
  something typed offline has not been sent.
- A tour of 3 to 6 stops per role, offered on the first visit, easy to skip, and started again
  from the top bar. It replaces "Things to try".
- The nightly reset text goes, except one sentence on the legal page.
- **Done when:** tests prove a real client has no switcher, one visitor leaving does not sign
  out another, and every tour stop exists for its role on computer and phone.

### S2. Database, roles and rules

- The migration of Section 6, the Principal role, the Finance Admin name, and Y1 to Y3.
- **Done when:** database tests act as every role and prove what it can **and cannot** do, two
  confirmations at once give one receipt, College tests pass unchanged, and rules SCH-02,
  SCH-03, SCH-06 and SCH-07 still hold.

### S3. The sample school

- Section 3, plus every list and total made safe above 1,000.
- **Done when:** totals on screen equal totals counted straight in the database, and the
  slowest main page answers in under a second on the development machine.

### S4. New look, menu and dashboards

- Page headers, compact tables, one set of status colors, side panels, cards on phones.
- A dashboard for each role: cards that open the matching page, attendance trend, what needs
  attention, coming up.

### S5. Students, admissions, guardians and staff

- Student list with filters and export; profile with tabs; admission in five steps with several
  guardians and a duplicate check; guardians and staff pages.
- WhatsApp button. In the demo it shows the message and sends nothing.

### S6. Attendance, grades and timetable

- Live counts, "Mark all present", large buttons; grade boxes that fit a phone.
- Submit, approve, send back with the reason at the top of the teacher's sheet.
- Timetable by class and by teacher. Attendance and new grades keep working offline.

### S7. Payments

- Waiting, confirmed and rejected lists; record, confirm, reject; balance before and after.
- The parent sees "being checked" until it is confirmed.

### S8. Families, report card and ID card

- Simple parent and student home with a child switcher; report card with remarks, result and
  signature lines; ID card to print; calendar for everyone.

### S9. Reports, activity and the security audit

- More reports with export; the activity history page.
- Then the audit of everything new, with the Trail of Bits skills: a review of each change,
  unsafe defaults, easy-to-misuse code, similar bugs elsewhere, third-party packages, and a
  check that each finding is real. Critical and important findings are fixed; the report goes
  in `docs/audits/`.
- **Done when:** the full test suite, accessibility checks and audit fixes are green, and every
  item in `docs/school-upgrade.md` is ticked.

## 8. Final stage: the owner's tasks

All in one place, in order, and also in `docs/owner-todo.md`. Nothing is needed before this.

1. **Look at the screenshots** of the finished demo that Claude sends, and say what to change.
2. **Approve the merge** into `main`. Claude then resets the live demos, so the new sample
   school appears, and checks them.
3. **Check one Supabase setting** if Claude's live check shows that sign-ins are being blocked:
   the sign-in limit of the demo project. Claude will say exactly where.
4. **Try each role** on your computer and your phone, 5 to 10 minutes each. Claude writes the
   checklist.
5. **Show it to one or two real schools** and tell Claude what confused them.
6. **Tell Claude it is finished**, or what to fix.

## 9. How the skills are used

| Skill                                  | Used for                                                        |
| -------------------------------------- | --------------------------------------------------------------- |
| Impeccable, ui-ux-pro-max, taste-skill | Layout, tables, the tour, phone screens (S1, S4 to S8)          |
| Emil Kowalski's three                  | Small movements, and leaving them out where people work fast    |
| Trail of Bits, six                     | The audit in S9, and S2 while writing the money and grade rules |
| Caveman                                | Short chat messages. Not for documents, questions or warnings   |

Corex colors and the approved mock-ups win when a skill suggests something else. Details:
`docs/skills.md`.

## 10. What could go wrong

| Risk                                               | What we do                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------- |
| College, Clinic or Finance breaks                  | Shared billing is untouched, new rules are off by default, all their tests run     |
| New code goes live before the new database         | The demos are reset right after the merge; pages may show errors for a few minutes |
| Visitors clear all waiting items in a day          | Generous numbers; the nightly rebuild brings them back                             |
| Someone types something offensive in a public demo | Same as today: it is gone at the next rebuild                                      |
