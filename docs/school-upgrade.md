# School demo upgrade

What we want to achieve, what the owner decided, and where we stand. Updated at the end of
every step. Last updated: 23 December 2026.

## Where we stand

| Step                                      | State                           |
| ----------------------------------------- | ------------------------------- |
| 1. Compare the owner's document with ours | Done (23 December 2026)         |
| 2. Owner's decisions                      | Done (23 December 2026)         |
| 3. Mock-ups, computer and phone           | Made, waiting for approval      |
| 4. Detailed plan, block by block          | After the mock-ups are approved |
| 5. Build                                  | After the plan is approved      |
| 6. Security audit and fixes               | After the build                 |

Nothing below is built yet.

## Goal

Someone who clicks **Try the demo** is inside the system within two clicks, is shown around,
and sees a school from Kindergarten to Grade 12 that looks and works like one they could run.

## Decisions (owner, 23 December 2026)

1. Keep the Corex brand: teal and orange, not the document's navy and teal.
2. The school runs from **Kindergarten to Grade 12** (today: Grades 7 to 12). Kindergarten has
   three levels, as in most Liberian schools: **ABC, K-I and K-II**. That makes 15 levels.
3. **Mobile money and bank transfers wait for a check** before the balance drops and a receipt
   is issued. Cash stays immediate.
4. Add a **Principal** role. Rename **Bursar** to **Finance Admin**.
5. Messages to parents: a button that opens WhatsApp with the message already written, for
   staff to send. The demo only shows a preview.
6. The **College demo stays as it is** for now. Part A below still covers it, because it is
   about how every demo is opened.
7. **Try the demo** goes straight to the login page, for every demo.
8. Every demo has a **role switcher**.
9. Remove the text about the demo resetting every night. The reset itself stays.
10. First-time visitors get a **guided tour** of the features.
11. The **Principal approves scores**.

## Part A: trying a demo (all four demos)

- [ ] **Try the demo** buttons on the website open the demo's login page directly. The
      product page keeps its screenshots under **Learn more**, without a second role picker.
- [ ] The general **Try a live demo** button lets the visitor choose School, Clinic or
      Finance, then opens that login page. School opens the High School demo; the product
      page keeps a link to the College demo.
- [ ] One click on a role signs in.
- [ ] A role switcher in the header of every page, on computer and phone. Demos only: real
      clients never get it.
- [ ] The banner no longer mentions the nightly reset, and neither do the product pages and
      questions on the website. The legal page keeps one sentence, because visitors should
      know that what they type is deleted.
- [ ] A guided tour on the first visit, for each role, that can be skipped and started again.
      It replaces the "Things to try" list, which shows parents tasks meant for staff.

To settle in the plan: the demos allow 10 sign-ins per internet address every 15 minutes.
A role switcher uses these up quickly, so the limit has to change without opening the demos to
abuse.

## Part B: the School itself (High School edition)

- [ ] **Student profile:** a header with the key facts, then tabs for Overview, Guardians,
      Academics, Attendance, Fees, Documents and Activity.
- [ ] **Admission:** steps with a final review, several guardians, an emergency contact and
      the previous school.
- [ ] **Student list:** filters for class, gender and balance, sorting and export. The empty
      "Program" column becomes "Class".
- [ ] **Dashboard:** cards that open the matching page, an attendance trend, recent activity
      and upcoming dates.
- [ ] **Attendance:** live counts, "Mark all present" and clearer buttons on phones.
- [ ] **Scores:** when scores are sent back, the teacher sees why.
- [ ] **Report card:** typed remarks, the promotion result and signature lines.
- [ ] **Payments:** a "waiting for check" step, then confirm or reject with a reason.
- [ ] **Principal** role and the **Finance Admin** name.
- [ ] **Parent and student home:** simpler than the staff layout, with a child switcher,
      results, balance and notices.
- [ ] **WhatsApp message** button, with a preview only in the demo.
- [ ] **Reports:** more of them, with export to Excel (CSV).
- [ ] **Student ID card** to print.
- [ ] **Activity history** screen for the Super Admin.
- [ ] **Design:** clearer page headers, compact tables, consistent status colors, side panels,
      and cards instead of wide tables on phones (the score boxes are cut off there today).
- [ ] **Sample data:** Kindergarten to Grade 12, some scores waiting for approval, some
      payments waiting for a check, and most families paid up.

Photo and document uploads stay off in the public demo, where anyone could upload anything.
The demo shows samples instead.

## Mock-ups

24 screens, 16 for a computer (the report card and ID card included) and 8 for a phone, are on
a private design canvas that the owner has the link to. They show sample data and are pictures
of the plan, not working software.

Choices made while drawing, to confirm with the mock-ups:

- After the Principal approves scores, the **Registrar still publishes** them to families.
- The menu says **Scores** and **Notices** instead of Grades and Announcements.
- One class for each level (15 classes, 360 students).
- The Finance Admin who recorded a payment can also confirm it. A stricter school may want a
  second person to do it.

## Later, or not at all

- **Later:** timetable, separate quiz, test and exam marks, discounts, Excel import.
- **Not planned:** library, transport, payroll in School, inventory, online payments, a
  simulated assistant. A demo should not show what we cannot deliver.
