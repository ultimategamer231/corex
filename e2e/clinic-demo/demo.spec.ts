// The Clinic demo (SPEC.md 11.2, 11.3): banner, role logins, sample records protected
// while visitors try the workflows on their own records, settings read-only, the
// export limit, and its screens at every width.
import { expect, test } from "@playwright/test";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { HOME, open } from "../clinic/helpers";

const demo = { demo: "clinic", home: HOME, quote: "clinic" } as const;
const logInAs = demoLogin(demo);

demoTests(demo);

test("sample appointments cannot be cancelled, the visitor's own can", async ({ page }) => {
  await logInAs(page, "Receptionist");
  // Tomorrow, or Monday when tomorrow is Sunday, is fully booked with sample appointments.
  const next = new Date(Date.now() + 86_400_000);
  if (next.getUTCDay() === 0) next.setUTCDate(next.getUTCDate() + 1);
  await open(page, `/appointments?date=${next.toISOString().slice(0, 10)}`);
  const sample = page
    .getByRole("listitem")
    .filter({ has: page.getByText("Booked", { exact: true }) })
    .first();
  await sample.getByRole("button", { name: "Cancel", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Reason/).fill("Trying it out");
  await dialog.getByRole("button", { name: "Cancel appointment", exact: true }).click();
  await expect(dialog.getByText(/cannot change sample records/)).toBeVisible();
  await page.keyboard.press("Escape");

  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Visitor");
  await form.getByRole("textbox", { name: "Last name" }).fill("Tester");
  await form.getByRole("combobox", { name: "Sex" }).selectOption("male");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(/Patient registered as PT-/)).toBeVisible();
  await page.getByRole("link", { name: "Book appointment" }).click();
  const book = page.getByRole("form", { name: "Book appointment" });
  await page.waitForLoadState("networkidle");
  await book.getByRole("combobox", { name: "Doctor" }).selectOption({ label: "Dr. Martha Tamba" });
  await book.getByLabel("Time").fill("07:00");
  await book.getByRole("button", { name: "Book appointment" }).click();
  await expect(page.getByText("Appointment booked.")).toBeVisible();
  const own = page.getByRole("listitem").filter({ hasText: "Visitor Tester" });
  await own.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel(/Reason/)
    .fill("Visitor test");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel appointment", exact: true })
    .click();
  await expect(own.getByText("Cancelled: Visitor test")).toBeVisible();
});

test("the Cashier takes a payment on a sample bill, and only asks to cancel one", async ({
  page,
}) => {
  await logInAs(page, "Cashier");
  await open(page, "/billing?status=issued");
  await page.getByRole("region", { name: "Bills" }).getByRole("link").first().click();
  await page.waitForLoadState("networkidle");
  const pay = page.getByRole("form", { name: "Record a payment" });
  await pay.getByRole("textbox", { name: /Amount/ }).fill("1");
  await pay.getByRole("button", { name: "Take the payment" }).click();
  await expect(page.getByText(/Payment recorded\. Receipt RCT-\d{6} is ready\./)).toBeVisible();

  await open(page, "/billing?status=paid");
  await page.getByRole("region", { name: "Bills" }).getByRole("link").nth(3).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Typed by mistake", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What happened").fill("Trying it out");
  await dialog.getByRole("button", { name: "Ask the Admin", exact: true }).click();
  await expect(page.getByRole("region", { name: "Waiting for the Admin" })).toContainText(
    "Trying it out",
  );
});

test("the Admin approves a sample refund (CLN-30)", async ({ page }) => {
  await logInAs(page, "Admin");
  await open(page, "/refunds");
  await page
    .getByRole("row", { name: /The X-ray machine is being repaired/ })
    .getByRole("link")
    .click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await open(page, "/refunds?tab=approved");
  await expect(
    page.getByRole("row", { name: /The X-ray machine is being repaired/ }),
  ).toBeVisible();
});

test("settings, features and users are read-only, long exports are refused", async ({ page }) => {
  await logInAs(page, "Admin");
  await open(page, "/settings");
  await expect(page.getByText("Changing it is turned off in the demo.")).toBeVisible();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("This is turned off in the demo.")).toBeVisible();
  await open(page, "/settings?tab=features");
  await expect(page.getByRole("switch", { name: "Wards and beds" })).toBeDisabled();
  await open(page, "/settings?tab=users");
  await expect(page.getByRole("region", { name: "Users" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Add a user" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Suspend/ })).toHaveCount(0);

  await open(page, "/reports?report=cash&from=2020-01-01");
  await expect(
    page.getByText("Demo exports are limited to 200 rows. Choose a shorter period."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download Excel" })).toHaveCount(0);
});

test("the consultation is paid first, then a doctor is asked (CLN-14)", async ({ page }) => {
  test.setTimeout(90_000);
  const last = `Payfirst${Date.now().toString(36)}`;
  await logInAs(page, "Receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Peter");
  await form.getByRole("textbox", { name: "Last name" }).fill(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("male");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await page.getByRole("link", { name: "Add to queue" }).click();
  await page.getByRole("button", { name: `Add Peter ${last} to the queue` }).click();
  const row = page.getByRole("row", { name: new RegExp(last) });
  await expect(row).toContainText("Pay first");
  await expect(row).toContainText("Consultation US$15.00 not paid");

  await page.context().clearCookies();
  await logInAs(page, "Cashier");
  await open(page, "/billing");
  await page.getByRole("link", { name: new RegExp(`Make the bill for Peter ${last}`) }).click();
  await page.waitForLoadState("networkidle");
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Make the bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. / })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const pay = page.getByRole("form", { name: "Record a payment" });
  await pay.getByRole("textbox", { name: /Amount/ }).fill("15");
  await pay.getByRole("button", { name: "Take the payment" }).click();
  await expect(page.getByRole("row", { name: /^Balance due/ })).toContainText("US$0.00");

  await page.context().clearCookies();
  await logInAs(page, "Receptionist");
  await open(page, "/queue");
  await expect(row).toContainText("Waiting");
  await row.getByRole("link", { name: "Send" }).click();
  await page.waitForLoadState("networkidle");
  const panel = page.getByRole("region", { name: `Send Peter ${last} to a doctor` });
  await panel.getByRole("radio", { name: /Martha Tamba/ }).check();
  await panel.getByRole("button", { name: "Send to Dr. Tamba" }).click();
  await expect(row).toContainText("Waiting for an answer");
});

const screens: { role: string; path: string; heading: string | RegExp }[] = [
  { role: "Admin", path: "/", heading: HOME },
  { role: "Admin", path: "/?show=week", heading: HOME },
  { role: "Admin", path: "/activity", heading: "Staff activity" },
  { role: "Admin", path: "/reports", heading: "Reports" },
  { role: "Admin", path: "/reports?report=unpaid", heading: "Reports" },
  { role: "Admin", path: "/reports?report=wards", heading: "Reports" },
  { role: "Lab", path: "/reports", heading: "Reports" },
  { role: "Pharmacist", path: "/reports", heading: "Reports" },
  { role: "Cashier", path: "/", heading: HOME },
  { role: "Receptionist", path: "/appointments", heading: "Appointments" },
  { role: "Receptionist", path: "/queue", heading: "Front desk" },
  { role: "Doctor", path: "/", heading: HOME },
  { role: "Doctor", path: "/my-patients", heading: "My patients" },
  { role: "Doctor", path: "/lab", heading: "Lab tests" },
  { role: "Receptionist", path: "/appointments?tab=online", heading: "Appointments" },
  { role: "Receptionist", path: "/appointments?tab=reminders", heading: "Appointments" },
  { role: "Cashier", path: "/deposits", heading: "Deposits" },
  { role: "Admin", path: "/deposits?tab=confirmed", heading: "Deposits" },
  { role: "Admin", path: "/settings?tab=booking", heading: "Settings" },
  { role: "Receptionist", path: "/plans", heading: "Treatment plans" },
  { role: "Receptionist", path: "/plans?tab=running", heading: "Treatment plans" },
  { role: "Receptionist", path: "/wards", heading: "Wards and beds" },
  { role: "Doctor", path: "/wards", heading: "Wards and beds" },
  { role: "Nurse", path: "/wards", heading: "Wards and beds" },
  { role: "Admin", path: "/settings?tab=wards", heading: "Settings" },
  { role: "Lab", path: "/", heading: HOME },
  { role: "Lab", path: "/lab", heading: "Lab tests" },
  { role: "Lab", path: "/lab/tests", heading: "Tests and normal values" },
  { role: "Pharmacist", path: "/", heading: HOME },
  { role: "Pharmacist", path: "/pharmacy", heading: "Pharmacy" },
  { role: "Pharmacist", path: "/pharmacy/ward", heading: "Medicines for the wards" },
  { role: "Pharmacist", path: "/pharmacy/given", heading: "Medicines given" },
  { role: "Pharmacist", path: "/pharmacy/stock", heading: "All medicines" },
  { role: "Admin", path: "/pharmacy/stock", heading: "All medicines" },
  { role: "Admin", path: "/pharmacy/changes", heading: "Stock changes" },
  { role: "Admin", path: "/refunds", heading: "Refunds" },
  { role: "Cashier", path: "/billing", heading: "Billing" },
  { role: "Cashier", path: "/products", heading: "Product sales" },
];

for (const screen of screens) {
  test(`demo ${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await logInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        await saveScreenshot(
          page,
          testInfo,
          `clinic-demo-${screen.role.toLowerCase()}${screen.path.replace(/[/?=]/g, "-") || "-home"}-${width}`,
        );
      }
    }
  });
}

test("a visitor books on the booking page and reception sees it (CLN-10)", async ({ page }) => {
  const name = `Visitor Booker ${Date.now().toString(36)}`;
  await setWidth(page, 390);
  await open(page, "/book");
  // The first visit offers the tour of the patient.
  await page.getByRole("button", { name: "Explore on my own" }).click();
  await page.getByRole("radio", { name: /Dental/ }).check({ force: true });
  await page.getByRole("button", { name: "Choose a day" }).click();
  await expect(page.getByRole("heading", { name: "When can you come?" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expectNoSeriousA11yViolations(page);
  await expectTouchTargets(page);
  await page.locator("label:has(input[name=at]:enabled)").last().click();
  await page.getByRole("button", { name: "Your details" }).click();
  await expect(page.getByText("In this demo, send nothing: type any reference.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Phone or WhatsApp").fill("0770 555 121");
  await page.getByLabel("Payment reference").fill("ANY 1");
  await page.getByRole("button", { name: "Send my booking" }).click();
  await expect(page.getByText(/^B-\d+$/)).toBeVisible();

  await logInAs(page, "Receptionist");
  await open(page, "/appointments?tab=online");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible();
  // The typed number is not kept in the demo.
  await expect(row).toContainText("+23100");
  await expect(row).not.toContainText("555 121");
});

test("the Lab does the urgent test first and sends the result (CLN-15)", async ({ page }) => {
  await logInAs(page, "Lab");
  // On a phone the state stands under the test, and choosing a patient goes to the form.
  await setWidth(page, 390);
  await open(page, "/lab");
  const first = page.getByRole("region", { name: "To do" }).getByRole("row").nth(1);
  await expect(first.getByText("Urgent").filter({ visible: true })).toBeInViewport({ ratio: 1 });
  await expect(first).toContainText("Malaria rapid test");
  await first.getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Malaria rapid test" })).toBeInViewport();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Result" });
  await form.getByRole("combobox", { name: "Result" }).selectOption("Positive");
  await expect(form.getByText("Normal negative. Not normal")).toBeVisible();
  await form.getByRole("button", { name: "Send to Dr. Zayzay" }).click();
  await expect(page.getByText("Not read yet.")).toBeVisible();
});

test("the Doctor sees a sample visit's signed notes and vitals", async ({ page }) => {
  await logInAs(page, "Doctor");
  await open(page, "/patients");
  await page.getByRole("region", { name: "Patients" }).getByRole("link").first().click();
  await page
    .getByRole("link", { name: /\d{1,2} \w{3} \d{4}, \d{2}:\d{2}/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: /^Visit: / })).toBeVisible();
  await expect(page.getByText(/Version \d, signed by Dr\./).first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("reception gives a waiting patient a bed, and the Admin cannot change the wards", async ({
  page,
}) => {
  await logInAs(page, "Receptionist");
  await open(page, "/wards");
  const waiting = page.getByRole("region", { name: "Waiting for a bed" });
  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("link", { name: "Give a patient a bed" }).click();
  const give = page.getByRole("form", { name: /^Choose a bed for / });
  await expect(give).toBeVisible();
  await page.waitForLoadState("networkidle");
  await give.getByRole("combobox", { name: "Bed" }).selectOption({ label: "M8" });
  await give.getByRole("button", { name: "Give this bed" }).click();
  await expect(waiting.getByRole("listitem")).toHaveCount(1);

  await page.context().clearCookies();
  await logInAs(page, "Admin");
  await open(page, "/settings?tab=wards");
  await expect(page.getByRole("region", { name: "Women's ward" })).toContainText("8 beds");
  await expect(page.getByRole("form", { name: "Add a ward" })).toHaveCount(0);
});

test("the ward shows its patients with charts, notes and a summary to sign", async ({ page }) => {
  test.setTimeout(60_000);
  await logInAs(page, "Nurse");
  await open(page, "/wards");
  const todo = page.getByRole("region", { name: "Next to do" });
  await todo.getByRole("link", { name: /^W1, / }).click();
  await expect(page.getByRole("region", { name: "Medicines today" })).toContainText(
    "Artesunate injection",
  );
  const stay = new URL(page.url()).pathname;
  for (const tab of ["care", "home", "bed"]) {
    await open(page, `${stay}?tab=${tab}`);
    for (const width of [390, 1440]) {
      await setWidth(page, width);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
    }
  }
  await open(page, stay);
  await page.getByRole("button", { name: "I have read this" }).click();
  await expect(page.getByText("From the last shift")).toHaveCount(0);
});

test("the pharmacist gives a paid medicine and brings some to a ward", async ({ page }) => {
  await logInAs(page, "Pharmacist");
  await open(page, "/pharmacy");
  await page.getByRole("button", { name: "Given to the patient" }).click();
  await expect(page.getByText("This patient is done")).toBeVisible();
  await open(page, "/pharmacy/ward");
  const round = page.getByRole("form", { name: "Bring to the ward" });
  await round
    .getByLabel(/How many/)
    .first()
    .fill("1");
  const seen = round.getByRole("checkbox", { name: /I checked the allergies/ });
  if (await seen.count()) await seen.check();
  await round.getByRole("button", { name: "Brought to the ward" }).click();
  await expect(page.getByRole("region", { name: "Brought today" })).toBeVisible();
  await expect(round.getByLabel(/How many/).first()).toHaveValue("");
});

test("a visitor books as the patient and finds the booking as the Receptionist", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await logInAs(page, "Patient", "What do you need?");
  await expect(page).toHaveURL(/\/book$/);

  // The tour of the patient: two stops, without a menu to point at.
  await page.getByRole("button", { name: "Take the tour" }).click();
  await page.getByRole("button", { name: "Start the tour" }).click();
  for (const title of [
    "No app, no account, no waiting on the phone",
    "The booking goes to the front desk",
  ]) {
    const card = page.getByRole("dialog", { name: title });
    await expect(card).toBeInViewport({ ratio: 1 });
    await expectNoSeriousA11yViolations(page);
    await card.getByRole("button", { name: "Next stop" }).click();
  }
  await page.getByRole("button", { name: "Finish" }).click();
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
  await setWidth(page, 390);
  await saveScreenshot(page, testInfo, "clinic-demo-patient-390");

  await page.getByRole("button", { name: "Choose a day" }).click();
  await expect(page.getByRole("heading", { name: "When can you come?" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.locator("label:has(input[name=at]:enabled)").last().click();
  await page.getByRole("button", { name: "Your details" }).click();
  const form = page.getByRole("form", { name: "Your details" });
  await page.waitForLoadState("networkidle");
  const name = `Garmai Visitor ${testInfo.retry}`;
  await form.getByLabel("Full name").fill(name);
  await form.getByLabel("Phone or WhatsApp").fill("0886 551 199");
  await form.getByLabel("Payment reference").fill("MM 4410 2299");
  await form.getByRole("button", { name: "Send my booking" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is in, Garmai" })).toBeVisible();

  await page.getByRole("button", { name: /^Viewing as Patient/ }).click();
  await page.getByRole("menuitem", { name: /^Receptionist/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: HOME })).toBeVisible({
    timeout: 15_000,
  });
  await open(page, "/appointments?tab=online");
  await expect(page.getByText(name).first()).toBeVisible();
});
