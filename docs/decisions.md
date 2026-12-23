# Decisions made for you

On 23 December 2026 you asked Claude to work on its own: decide, keep track, and leave your
review and your own tasks for the last phase. This is the list to review then. Say the number
and what you want instead; "How to change it" shows what that takes.

What you decided yourself is not repeated here (`docs/school-upgrade.md`, Decisions). Technical
details of the same decisions are in `PROGRESS.md` under the numbers in brackets.

## What Claude still leaves to you

Anything that costs money, needs your passwords or keys, sends messages to real people, deletes
real client data, or changes prices and contracts. These wait in `docs/owner-todo.md` and do
not stop the rest of the work.

## Major: please look at these

| No.  | Decision                                                                                                                                                                   | Why                                                                                              | How to change it                      |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------- |
| M-1  | The School upgrade was merged on your "auto pilot" message, which answered the question about the merge                                                                    | Everything was tested, and the demos hold sample data only                                       | Claude can put the old version back   |
| M-2  | The three School rules (Principal approves, only the Finance Admin changes money, payments wait) have no switch in the app; Corex sets them (D100)                         | An Admin could otherwise switch a rule off, take a payment, and switch it on again               | Add switches to Settings: small       |
| M-3  | A payment reference can be used once in the whole school, even if typed with other spaces or capitals. A rejected or voided payment frees it (D100)                        | Stops the same mobile money message from being used twice                                        | Small, but it weakens the protection  |
| M-4  | The Registrar sees no fees or balances, and the Finance Admin sees no grades or attendance (D103)                                                                          | It follows the table of roles you approved, where a drawing said otherwise                       | Small                                 |
| M-5  | The Principal does not see the activity history; only the Admin does (D102, D115)                                                                                          | The approved table says so. The weak side: nobody but the Admin can check the Admin              | Small: open it to the Principal       |
| M-6  | Corex sends no WhatsApp messages itself. The button opens WhatsApp with a text that staff can change and send (D104)                                                       | No cost per message and no messages by mistake                                                   | Automatic sending is a larger project |
| M-7  | People type the timetable; Corex refuses clashes but does not make a timetable (D108)                                                                                      | Making timetables is outside the agreed first version                                            | A larger project                      |
| M-8  | A marking period keeps its weight once a grade in it is published. The Principal reopens the grades first, with a reason (D118)                                            | Otherwise averages that families already saw could change without a trace                        | Small                                 |
| M-9  | The admin's checks will run from the website's database (free) every 10 minutes and at 07:00. GitHub's schedule stays as a second line (D119)                              | GitHub ran the 10-minute check 3 to 10 hours apart, so an alert could be hours late              | One command switches it off           |
| M-10 | Only `main` is deployed by Vercel. Work in progress has no preview address any more (D120)                                                                                 | The free plan allows about 100 deployments a day; the previews used them up on 23 December       | One setting per app                   |
| M-11 | A known weakness of the phone app stays: an admin can make their own computer session last as long as a phone's (D121)                                                     | It needs that admin's password and code, gives no extra rights, and shows as a phone in Settings | Needs Google's device check: medium   |
| M-12 | Moving students from Excel is a command Corex runs for the school, not a page in the app. It takes students, classes and one guardian each; no fees or old balances (D123) | The website sells it as a service. Old balances are money and need the school's own check first  | A page for schools: a new block       |

## Minor: only if something looks odd

| No.  | Decision                                                                                                                                      | Why                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| m-1  | The welcome tour shows once per role on a device. On phones "Get this system" is inside the role menu (D99)                                   | No room for three buttons on a small phone                |
| m-2  | The Principal can write announcements (D100)                                                                                                  | Principals usually do                                     |
| m-3  | A second student with the same name and birth date needs a tick to confirm (D104)                                                             | Doubles are the most common mistake in a register         |
| m-4  | Admission has a step for papers received, not for fees (D103)                                                                                 | The Registrar does not handle money                       |
| m-5  | Excel files in the demo hold at most 200 rows (D105)                                                                                          | The demo is open to everyone                              |
| m-6  | A grade that moves 15 points or more from the period before is pointed out to the Principal; nothing is blocked (D106)                        | Finds typing mistakes                                     |
| m-7  | Every member can see the timetable with teachers' names (D107)                                                                                | It hangs on the classroom door                            |
| m-8  | Families see a rejected payment with its reason for 30 days (D109)                                                                            | They need to act on it                                    |
| m-9  | Parents and students open the report card from Grades; they have no Reports page (D110)                                                       | One place less to look                                    |
| m-10 | The class teacher sees class averages; the Principal sees the class rank (D111)                                                               | Both write remarks about them                             |
| m-11 | A saved report card remark can be changed but not emptied (D112)                                                                              | A card already handed out should not lose its words       |
| m-12 | ID cards print five to a page, to cut and fold (D113)                                                                                         | Works on any printer                                      |
| m-13 | Reports show one row per class, or per student once a class is chosen (D114)                                                                  | A list of 1,008 students is not a report                  |
| m-14 | The demo comes with sample activity (D116)                                                                                                    | An empty history shows nothing                            |
| m-15 | No device keeps a PDF, spreadsheet or download (D117)                                                                                         | Shared computers                                          |
| m-16 | Six moderate warnings about building tools were left to the weekly updates (`docs/audits/school-upgrade.md`)                                  | They cannot be reached through the apps                   |
| m-17 | Student photos: High School only for now, seen by the office (Admin, Principal, Registrar, Finance Admin), not by teachers or families (D122) | Children's pictures: the fewest eyes that still need them |
| m-18 | The demo shows how a photo will look but keeps none (D122)                                                                                    | Strangers could post pictures that other visitors see     |
| m-19 | Two sample students no longer have the same first and middle name ("Bendu Bendu")                                                             | It looked like a mistake                                  |
