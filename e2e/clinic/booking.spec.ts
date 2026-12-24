// Online booking (docs/clinic-plan.md, H6): a patient books on a phone without a sign-in, the
// cashier checks the deposit (CLN-31), reception finds out who it is (CLN-10), and the deposit
// comes off the bill. The page never says who is known (CLN-11) and shows another phone nothing.
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 45_000 });

const suffix = Date.now().toString(36);
const last = `Book${suffix}`;
const patient = `Teta ${last}`;
const reference = `OM ${suffix}`;
let number = "";
/** The phone's cookies, so later tests are the same phone. */
let phone: Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>> = [];
let appointment = "";

async function fits(page: Page, widths = [360, 1440]) {
  for (const width of widths) {
    await setWidth(page, width);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

/** Goes to the last day on the page and takes the last or the given free time from the end. */
async function lastTime(page: Page, fromEnd = 1) {
  const days = page.getByRole("navigation", { name: "Days" });
  const day = days.getByRole("link").filter({ hasNotText: "days" }).last();
  await day.click();
  await expect(day).toHaveAttribute("aria-current", "date");
  await page.waitForLoadState("networkidle");
  const free = page.locator("input[name=at]:enabled");
  await free.nth((await free.count()) - fromEnd).check({ force: true });
}

test("a patient books in three steps", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/book");
  await expect(page.getByRole("heading", { level: 1, name: "What do you need?" })).toBeVisible();
  await expect(page.getByText("Emergency?")).toBeVisible();
  await fits(page);
  await setWidth(page, 390);
  await page.getByRole("radio", { name: /See a doctor/ }).check({ force: true });
  await page.getByRole("button", { name: "Choose a day" }).click();

  await expect(page.getByRole("heading", { name: "When can you come?" })).toBeVisible();
  await fits(page);
  await setWidth(page, 390);
  await lastTime(page);
  await page.getByRole("button", { name: "Your details" }).click();

  const form = page.getByRole("form", { name: "Your details" });
  await expect(form).toBeVisible();
  await expect(form.getByText("0770 000 000")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await fits(page);
  await setWidth(page, 390);
  await form.getByLabel("Full name").fill(patient);
  await form.getByLabel("Phone or WhatsApp").fill("12");
  await form.getByLabel("Payment reference").fill(reference);
  await form.getByRole("button", { name: "Send my booking" }).click();
  await expect(form.getByText("Enter a phone number like 0770 001 234")).toBeVisible();
  await form.getByLabel("Phone or WhatsApp").fill("0886 551 122");
  await form.getByRole("button", { name: "Send my booking" }).click();

  await expect(page.getByRole("heading", { name: "Your booking is in, Teta" })).toBeVisible();
  await expect(page.getByText("Checking")).toBeVisible();
  await expect(page.getByText("An ID card.")).toBeVisible();
  number = (await page.getByText(/^B-\d+$/).textContent()) ?? "";
  expect(number).toMatch(/^B-\d+$/);
  await page.waitForLoadState("networkidle");
  await fits(page);
  phone = await page.context().cookies();
});

test("the booking moves to another time, and another phone sees nothing", async ({
  page,
  browser,
}) => {
  await page.context().addCookies(phone);
  await open(page, "/book");
  await page.getByRole("link", { name: /You have a booking/ }).click();
  await page.getByRole("link", { name: "Change the time" }).click();
  await expect(page.getByRole("heading", { name: "Choose another time" })).toBeVisible();
  await lastTime(page, 2);
  await page.getByRole("button", { name: "Move my booking" }).click();
  await expect(page.getByText("Your booking is moved.")).toBeVisible();
  await expect(page.getByText(number)).toBeVisible();

  const other = await browser.newContext();
  const stranger = await other.newPage();
  await open(stranger, `/book/mine?new=${number.slice(2)}`);
  await expect(stranger).toHaveURL(/\/book$/);
  await expect(stranger.getByText(patient)).toHaveCount(0);
  // Without a sign-in the staff's pages stay closed.
  await open(stranger, "/deposits");
  await expect(stranger).toHaveURL(/\/login/);
  await other.close();
});

test("the cashier does not find the money, then does", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, "/deposits");
  await page.getByRole("link", { name: patient }).click();
  const detail = page.getByRole("region", { name: patient });
  await expect(detail.getByText(reference)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await fits(page);
  await confirm(page, "The money is not there", "Not found");

  await page.context().clearCookies();
  await page.context().addCookies(phone);
  await open(page, "/book/mine");
  await expect(page.getByText("Not found", { exact: true })).toBeVisible();
  await page.getByLabel("Payment reference").fill(`${reference} B`);
  await page.getByRole("button", { name: "Send it again" }).click();
  await expect(page.getByText("Checking")).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "cashier");
  await open(page, "/deposits");
  await page.getByRole("link", { name: patient }).click();
  await page.getByRole("button", { name: "The money is there" }).click();
  await expect(page.getByRole("link", { name: patient })).toHaveCount(0);
  await open(page, "/deposits?tab=confirmed");
  await expect(page.getByRole("link", { name: patient })).toBeVisible();
});

test("reception registers the new patient from the booking", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/appointments?tab=online");
  await fits(page);
  await page
    .getByRole("link", { name: `Check who this is : ${patient}` })
    .click({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Check who this is" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  appointment = new URL(page.url()).pathname;
  await fits(page);
  // Nobody is checked in before reception knows who it is.
  await expect(page.getByRole("button", { name: "Check in" })).toHaveCount(0);
  await page.getByRole("link", { name: "Register as a new patient" }).click();
  const form = page.getByRole("form", { name: "Register patient" });
  await page.waitForLoadState("networkidle");
  await expect(form.getByRole("textbox", { name: "First name" })).toHaveValue("Teta");
  await expect(form.getByRole("textbox", { name: "Last name" })).toHaveValue(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(`The booking is on the record of ${patient} now.`)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(appointment));
  await expect(page.getByRole("button", { name: "Check in" })).toBeVisible();
  // A wrong choice can still be corrected.
  await page.getByRole("link", { name: "Not this patient?" }).click();
  await expect(page.getByRole("heading", { name: "Check who this is" })).toBeVisible();
});

test("the deposit comes off the patient's bill, with a receipt", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, "/deposits?tab=confirmed");
  await page.getByRole("link", { name: patient }).click();
  await page.getByRole("region", { name: patient }).getByRole("link", { name: /^PT-/ }).click();
  await expect(page).toHaveURL(/\/patients\//);
  const id = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  await open(page, `/billing/new?patient=${id}`);
  await page
    .getByRole("form", { name: "New bill" })
    .getByRole("button", { name: "Create bill" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Draft bill" })).toBeVisible();
  const add = page.getByRole("form", { name: "Add a service" });
  const service = (await add.getByRole("option").allTextContents()).find((l) =>
    l.startsWith("Consultation"),
  );
  await add.getByRole("combobox", { name: "Service" }).selectOption({ label: service ?? "" });
  await add.getByRole("button", { name: "Add service" }).click();
  await expect(add.getByText(/added\.$/)).toBeVisible();
  await confirm(page, "Issue bill", "Issue bill");
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. \d+$/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await fits(page);
  await page.getByRole("button", { name: "Take US$5.00 off this bill" }).click();
  await expect(page.getByText(/Payment recorded\. Receipt RCT-\d{6} is ready\./)).toBeVisible();
  await expect(page.getByRole("row", { name: /Balance due/ })).toContainText("US$10.00");
  await expect(page.getByRole("button", { name: /off this bill/ })).toHaveCount(0);

  // The money is in the day's cash once: as the deposit, not again as the payment.
  await open(page, "/reports");
  await expect(page.getByRole("row", { name: new RegExp(`Deposit.*${last}`) })).toHaveCount(1);
  await expect(page.getByRole("row", { name: new RegExp(last) })).toHaveCount(1);
});

test("the Admin sets up the booking page", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=booking");
  await fits(page);
  const hours = page.getByRole("form", { name: "Hours" });
  await hours.getByRole("group", { name: "Sunday" }).getByLabel("Closes").fill("07:00");
  await hours.getByRole("button", { name: "Save the hours" }).click();
  await expect(hours.getByText(/Sunday: closing comes after opening/)).toBeVisible();
  await hours.getByRole("group", { name: "Sunday" }).getByLabel("Closes").fill("16:00");
  await hours.getByLabel("What patients should bring").fill("An ID card. And your card.");
  await hours.getByRole("button", { name: "Save the hours" }).click();
  await expect(hours.getByText("Saved. Bookings already made keep their time.")).toBeVisible();

  const deposit = page.getByRole("form", { name: "Deposit" });
  await deposit.getByRole("button", { name: "Save the deposit" }).click();
  await expect(deposit.getByText("Saved. New bookings ask for this deposit.")).toBeVisible();

  const service = page.getByRole("form", { name: "Put a service on the page" });
  await service
    .getByRole("combobox")
    .selectOption({ label: await label(service, "Malaria rapid test") });
  await service.getByLabel("Name patients see").fill("Malaria test");
  await service.getByRole("button", { name: "Put it on the page" }).click();
  await expect(page.getByRole("list", { name: "On the page" })).toContainText("Malaria test");
  await confirm(page, "Take off : Malaria test", "Take off");
  await expect(page.getByRole("list", { name: "On the page" })).not.toContainText("Malaria test");

  // A day off closes the day on the patient's page.
  const day = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  const off = page.getByRole("form", { name: "Add a day off" });
  await off.getByLabel("Day").fill(day);
  await off.getByLabel("Reason").fill("Holiday");
  await off.getByRole("button", { name: "Add the day off" }).click();
  await expect(off.getByText(/Nobody can book/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Days off" })).toContainText("Holiday");
  await page
    .getByRole("list", { name: "Days off" })
    .getByRole("button", { name: /^Remove/ })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Open it again" }).click();
  await expect(page.getByText("No days off are planned.")).toBeVisible();

  // The consultation fee is chosen from the price list.
  await open(page, "/settings?tab=features");
  const fee = page.getByRole("form", { name: "Consultation fee" });
  await fee.getByRole("combobox").selectOption({ label: await label(fee, "Consultation") });
  await fee.getByRole("button", { name: "Save the fee" }).click();
  await expect(fee.getByText(/New patients in the queue are charged this price/)).toBeVisible();
});

async function label(form: Locator, start: string): Promise<string> {
  const found = (await form.getByRole("option").allTextContents()).find((l) => l.startsWith(start));
  if (!found) throw new Error(`No option starts with ${start}`);
  return found;
}
