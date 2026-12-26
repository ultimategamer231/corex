# Audit of Corex Tools (blocks T1 to T13)

Date: 26 December 2026. Scope: everything on the branch `claude/tools`: the four tools, the free accounts with their database change (`0022_tools.sql`), the Corex Tools page and the daily job in Corex Admin, the links on the website, and the two outside packages for PDF. Only critical or important items are listed.

## Result

No critical defects. Nothing was found that sends what a person types or opens away from the phone. No way was found to read, change or guess somebody else's account. One important fault was found in this last audit and fixed, and one small one on the screen. Outside packages: no known weak points, neither in the two PDF packages nor in anything they bring along.

## Fixed during this audit

1. **Half an emoji could close the QR tool for good** (important, for the person it happens to). When a message was cut exactly in the middle of an emoji, the page stopped with an error. The message is saved, so the page stopped again at every visit. Now such a half sign is taken out wherever a text is cut (`cutText` in `apps/tools/lib/saved-text.ts`), in all four tools. Test: "opens a text that was cut in the middle of an emoji".

2. **Buttons stuck out at the side for a moment** (screen). When a window became narrow while photos or pages were being put in order, the row of buttons for computers was still there for a split second. It wraps now.
3. **A test made the codes of other tests expire** (tests only). Run at the same moment, another test then failed now and then. It changes only its own code now.

Every earlier block had its own review. What those found was fixed in its block, each with a test (`PROGRESS.md`, Tools T1 to T12).

## What was attacked, and held

- **Nothing leaves the phone (TOOL-01).** The browser itself refuses to talk to any address except Corex Tools and the visit counter. A test types and opens marked words and files in every tool and looks through everything the page sends; planted leaks prove that the test would notice.
- **The one address that takes something** (`/api/account/...`) refused: other websites, look-alike addresses, a missing or empty sender, forms, more than 4 KB (also when the size is hidden), unknown fields, several addresses at once, extra lines in an email address, database commands, and made-up sign-ins.
- **Files from strangers (TOOL-09).** About 27,000 damaged PDFs, made from real ones by cutting, mixing and changing them: each one opened or got its message. No crash; the slowest took 30 thousandths of a second. Programs inside a PDF or a picture do not run and do not get into the new file.
- **Damaged saved work and backups (TOOL-21).** About 38,000 openings of damaged invoices, receipts, CVs and codes, in every look, with extremely long, foreign and invisible signs. Only the fault above. No letters ran over each other or over the edge of the page.
- **Tapping without sense.** About 2,300 random taps and texts in the QR codes, invoices, CV, PDF tools and the account page, with Back, reload and refused questions in between: no error, and nothing asked from another website.
- **Codes and limits (ACC-03, ACC-06).** A code works once, for 10 minutes, for 5 tries, also with many phones at the same moment. Nobody can get past the limits by asking at the same time.
- **Who has an account (ACC-04)** cannot be learned from the answer, the screen or the time it takes.
- **The database.** Visitors and people signed in to other Corex products can read nothing. Corex Admin sees the list and can delete. The log says that somebody was deleted or how many were exported, never who.
- **Settings.** Without a setting the accounts are off and the tools go on; nothing falls back to something unsafe. The test address for emails works only on the same computer. Error messages to visitors say nothing about the inside.
- **Addresses of files.** The pages for the PDF helper files and the share pictures give out only their own files.
- **Too much, too large, full.** 50 MB, 200 pages, 40 photos, a full phone, a browser that saves nothing, two tabs at once, and an internet connection that goes away in the middle: each is tested and each has its words.

## Known limits

- **60 codes a day for everybody together,** because Resend's free plan sends 100 emails a day. Somebody who wants to be a nuisance could use them up from several connections (20 an hour each). Then nobody can sign in newly until the next day; the tools and downloads go on, with the line.
- **The line at the bottom is a request, not a lock.** Everything happens on the phone, so a person with technical skill can take the line out.
- **Work is only on the phone.** Whoever loses the phone or clears the browser loses it, unless there is a backup. The pages say so.
- **Anybody with the unlocked phone can open the saved work.** On a shared computer nothing is saved when the person says that it is shared.
- **The newsletter is not sent by Corex Tools.** The export has a stop link for each person who said yes. The list must be exported again before each newsletter, so that a "no" counts at once.
- **Not tested, because Claude cannot:** a real phone (above all a cheap one with large PDFs), printed paper, Microsoft Word, the real email service, and how WhatsApp shows the pictures. These are on the owner's list.

## Seen outside Corex Tools, not changed

- **The hotel demo cannot be made anew on a Saturday.** Its first event is booked 78 days back, but the halls exist only from day 77. When today is a Saturday, `demo-hotel.db.test.ts` and "Demo reset" for the hotel stop with "Choose a hall." It is the same on `main`. The place: `PAST_EVENTS.forEach` in `packages/db/src/demo/hotel.ts` (`d - 12` may not be before `START`).
- **The export of Leads in Corex Admin** gets at most 1,000 rows from the database at once, without a message. It matters only once there are more leads than that.
