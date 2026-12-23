# School demo upgrade

What we want to achieve, what the owner decided, and where we stand. Updated at the end of
every step. Last updated: 23 December 2026.

## Where we stand

| Step                                      | State                       |
| ----------------------------------------- | --------------------------- |
| 1. Compare the owner's document with ours | Done (23 December 2026)     |
| 2. Owner's decisions                      | Done (23 December 2026)     |
| 3. Mock-ups, computer and phone           | Done (23 December 2026)     |
| 4. Detailed plan, block by block          | Approved (23 December 2026) |
| 5. Build                                  | S1 to S4 done, S5 next      |
| 6. Security audit and fixes               | After the build             |

The plan is in `docs/school-upgrade-plan.md`. A ticked item below is built and tested on the
branch; the live demos change after the owner approves the merge.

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
11. The **Principal approves grades**, and families see them as soon as that is done.
12. The **Finance Admin records and confirms** payments. Admin and Principal can only look.
13. The menu says **Grades** and **Announcements**.
14. **About 1,000 students**, with classes of different sizes.

## Part A: trying a demo (all four demos)

- [x] **Try the demo** buttons on the website open the demo's login page directly. The
      product page keeps its screenshots under **Learn more**, without a second role picker.
- [x] The general **Try a live demo** button lets the visitor choose School, Clinic or
      Finance, then opens that login page. School opens the High School demo; the product
      page keeps a link to the College demo.
- [x] One click on a role signs in.
- [x] A role switcher in the header of every page, on computer and phone. Demos only: real
      clients never get it.
- [x] The banner no longer mentions the nightly reset, and neither do the product pages and
      questions on the website. The legal page keeps one sentence, because visitors should
      know that what they type is deleted.
- [x] A guided tour on the first visit, for each role, that can be skipped and started again.
      It replaces the "Things to try" list, which shows parents tasks meant for staff.

The demos now allow 40 sign-ins and role changes per internet address every 15 minutes (it was
10), and signing out no longer signs out other visitors using the same demo account.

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
- [ ] **Grades:** when grades are sent back, the teacher sees why.
- [ ] **Report card:** typed remarks, the promotion result and signature lines.
- [ ] **Payments:** a "waiting for check" step, then confirm or reject with a reason. (Works on
      each invoice since S2; the page with all waiting payments comes in S7.)
- [x] **Principal** role and the **Finance Admin** name.
- [ ] **Parent and student home:** simpler than the staff layout, with a child switcher,
      grades, balance and announcements.
- [ ] **WhatsApp message** button, with a preview only in the demo.
- [ ] **Reports:** more of them, with export to Excel (CSV).
- [ ] **Student ID card** to print.
- [ ] **Activity history** screen for the Admin.
- [ ] **Calendar, Timetable, Guardians and Staff** pages (proposed in the plan, Section 2).
- [ ] **Design:** clearer page headers, compact tables, consistent status colors, side panels,
      and cards instead of wide tables on phones (the grade boxes are cut off there today).
- [x] **Sample data:** Kindergarten to Grade 12, about 1,000 students, some grades waiting for
      approval, some payments waiting for a check, and most families paid up.

Photo and document uploads stay off in the public demo, where anyone could upload anything.
The demo shows samples instead.

## Mock-ups

26 screens, 18 for a computer (the report card and ID card included) and 8 for a phone, are on
a private design canvas that the owner has the link to. They show sample data and are pictures
of the plan, not working software. Updated on 23 December with decisions 11 to 14 and two new
screens, Timetable and Calendar.

## Later, or not at all

- **Later:** a guided setup for new schools, separate quiz, test and exam marks, discounts, Excel import.
- **Not planned:** library, transport, payroll in School, inventory, online payments, a
  simulated assistant. A demo should not show what we cannot deliver.
