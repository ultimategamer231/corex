// Prescriptions and treatment plans (docs/clinic-plan.md, H5): the allergy check on every
// medicine (CLN-28), an offer that is billed only after the patient says yes (CLN-19), a
// session booked and paid in parts, and stopping. Leaves no plan open.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial", timeout: 90_000 });

const suffix = Date.now().toString(36);
const last = `Plan${suffix}`;
const patient = `Varney ${last}`;
const code = suffix.toUpperCase().slice(-6);
const physio = `Physiotherapy ${suffix}`;
const belt = `Belt ${suffix}`;
let visitUrl = "";
let planUrl = "";
let patientUrl = "";

async function as(page: Page, role: Parameters<typeof signInAs>[1]) {
  await page.context().clearCookies();
  await signInAs(page, role);
}

async function fits(page: Page) {
  for (const width of [390, 1440]) {
    await setWidth(page, width);
    // Nothing half under the top bar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

test("a patient with an allergy is in a visit", async ({ page }) => {
  await signInAs(page, "admin");
  for (const [name, letter, kind, price] of [
    [physio, "P", "service", "20"],
    [belt, "B", "product", "12"],
  ] as const) {
    await open(page, "/settings?tab=prices");
    const form = page.getByRole("form", { name: "Add a service" });
    await form.getByRole("textbox", { name: "Name" }).fill(name);
    await form.getByRole("textbox", { name: "Code" }).fill(`${letter}${code}`);
    await form.getByRole("combobox", { name: "Kind" }).selectOption(kind);
    await form.getByRole("textbox", { name: "Price" }).fill(price);
    await form.getByRole("button", { name: "Add to the price list" }).click();
    await expect(form.getByText(`${name} added to the price list.`)).toBeVisible();
  }

  await as(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Varney");
  await form.getByRole("textbox", { name: "Last name" }).fill(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("male");
  await form.getByLabel("Date of birth").fill("1980-04-10");
  await form.getByRole("textbox", { name: "Phone", exact: true }).fill("0770001234");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("yes");
  await form.getByRole("textbox", { name: "Allergy details" }).fill("Penicillin");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(/Patient registered as PT-/)).toBeVisible();
  patientUrl = new URL(page.url()).pathname;
  await page.getByRole("link", { name: "Add to queue" }).click();
  await page.getByRole("button", { name: `Add ${patient} to the queue` }).click();
  await expect(page.getByRole("heading", { name: `Send ${patient} to a doctor` })).toBeVisible();

  await as(page, "clinician");
  await open(page, "/my-patients");
  await page
    .getByRole("form", { name: `Take ${patient}` })
    .getByRole("button")
    .click();
  await page
    .getByRole("form", { name: `Start visit for ${patient}` })
    .getByRole("button")
    .click();
  await expect(page.getByRole("heading", { level: 1, name: `Visit: ${patient}` })).toBeVisible();
  visitUrl = new URL(page.url()).pathname;
});

test("every medicine needs the allergy check (CLN-28)", async ({ page }) => {
  await signInAs(page, "clinician");
  await open(page, visitUrl);
  const card = page.getByRole("region", { name: "Prescription" });
  const form = page.getByRole("form", { name: "Add a medicine" });
  await expect(form.getByRole("note")).toContainText("Allergies: Penicillin");
  const add = async (name: string, seen: boolean) => {
    await form.getByRole("combobox", { name: "Medicine and strength" }).fill(name);
    await form.getByRole("textbox", { name: "How much" }).fill("2 tablets");
    await form.getByRole("combobox", { name: "How often" }).fill("Three times a day");
    await form.getByRole("spinbutton", { name: "For how many days" }).fill("3");
    if (seen) await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "Add the medicine" }).click();
  };
  await add("Paracetamol 500 mg", false);
  await expect(form.getByText("Check the allergies first: Penicillin")).toBeVisible();
  // What was typed stays; the tick is all that is missing.
  await expect(form.getByRole("textbox", { name: "How much" })).toHaveValue("2 tablets");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Add the medicine" }).click();
  await expect(card.getByRole("listitem")).toContainText("2 tablets, three times a day, 3 days");
  // The next one needs its own tick.
  await expect(form.getByRole("checkbox")).not.toBeChecked();
  await add("Amoxicillin 500 mg", true);
  await expect(card.getByRole("listitem")).toHaveCount(2);
  await fits(page);
  await confirm(page, "Take off : Amoxicillin 500 mg", "Take off", "Allergic to it");
  await expect(card.getByRole("listitem")).toHaveCount(1);
  const pdf = await page.request.get(`${visitUrl}/prescription`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  // Medicines are for doctors: not for the nurse, the front desk or the Admin.
  for (const role of ["nurse", "receptionist", "admin"] as const) {
    await as(page, role);
    await open(page, patientUrl);
    await expect(page.getByRole("region", { name: "Medicines" }), role).toHaveCount(0);
    await expect(page.getByText("Paracetamol 500 mg"), role).toHaveCount(0);
    expect((await page.request.get(`${visitUrl}/prescription`)).status(), role).toBe(404);
  }
});

test("the Doctor makes a plan; the front desk writes the answer (CLN-19)", async ({ page }) => {
  await signInAs(page, "clinician");
  await open(page, visitUrl);
  const card = page.getByRole("region", { name: "Treatment plan" });
  await card.getByText("Make a plan").click();
  const form = page.getByRole("form", { name: "Make a treatment plan" });
  await form
    .getByRole("combobox", { name: "Treatment" })
    .selectOption({ label: `${physio}: US$20.00` });
  await form.getByRole("spinbutton", { name: "Times" }).fill("6");
  await form.getByRole("textbox", { name: "Note" }).fill("Lower back, twice a week");
  await form.getByRole("button", { name: "Add a treatment" }).click();
  const second = form.getByRole("group", { name: "Treatment 2" });
  await second
    .getByRole("combobox", { name: "Treatment" })
    .selectOption({ label: `${belt}: US$12.00` });
  await expect(form.getByText("US$132.00")).toBeVisible();
  await fits(page);
  await form.getByRole("button", { name: "Make the plan" }).click();
  const link = card.getByRole("link", { name: `6 times ${physio}, ${belt}` });
  await expect(link).toBeVisible();
  planUrl = (await link.getAttribute("href")) ?? "";

  // Nothing for the cashier before the patient says yes.
  await as(page, "cashier");
  await open(page, "/billing");
  await expect(page.getByRole("heading", { level: 1, name: "Billing" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(`Make the bill for ${patient}`) }),
  ).toHaveCount(0);
  await open(page, planUrl);
  await expect(page.getByRole("button", { name: "The patient says yes" })).toHaveCount(0);

  await as(page, "receptionist");
  await open(page, "/plans");
  await page.getByRole("link", { name: patient }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Treatment plan for ${patient}` }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  const whatsapp = await page.getByRole("link", { name: /Send on WhatsApp/ }).getAttribute("href");
  expect(whatsapp).toContain("wa.me/231770001234");
  const pdf = await page.request.get(`${planUrl}/print`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await fits(page);
  await page.getByRole("button", { name: "Wants time to think" }).click();
  await expect(page.getByText("The patient wants time to think")).toBeVisible();
  await page.getByRole("button", { name: "The patient says yes" }).click();
  await expect(page.getByRole("heading", { name: "How will the patient pay?" })).toBeVisible();
});

test("it is paid in parts, booked and done", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, planUrl);
  const pay = page.getByRole("form", { name: "How the patient pays" });
  await pay.getByRole("radio", { name: "In parts" }).check();
  await expect(pay.getByText("Adds up to US$132.00.")).toBeVisible();
  const first = pay.getByRole("group", { name: "Payment 1" }).getByLabel(/^Amount/);
  await first.fill("40");
  await expect(pay.getByText(/US\$4\.00 is missing/)).toBeVisible();
  await pay.getByRole("button", { name: "Send to the cashier" }).click();
  await expect(pay.getByText("The payments must add up to the price of the plan")).toBeVisible();
  await first.fill("44");
  await fits(page);
  await pay.getByRole("button", { name: "Send to the cashier" }).click();
  const payments = page.getByRole("region", { name: "Payments" });
  await expect(payments).toContainText("Treatment plan, payment 1 of 3");
  await expect(payments.getByText("Later", { exact: true })).toHaveCount(2);

  const sessions = page.getByRole("region", { name: "Sessions" });
  await sessions.getByText("Book session 1").click();
  const book = page.getByRole("form", { name: "Book session 1" });
  await book.getByRole("combobox", { name: "Doctor" }).selectOption({ index: 1 });
  // A time of its own, so other tests on the same day never meet it.
  await book
    .getByLabel("Date")
    .fill(
      new Date(Date.now() + (200 + (Date.now() % 100)) * 86_400_000).toISOString().slice(0, 10),
    );
  await book.getByLabel("Time").fill("06:00");
  await book.getByRole("button", { name: "Book", exact: true }).click();
  await expect(sessions.getByText("Booked", { exact: true })).toBeVisible();
  await fits(page);

  await as(page, "cashier");
  await open(page, "/billing");
  await page.getByText(/^Payments to come/).click();
  await expect(page.getByRole("link", { name: `Pay early : ${patient}` }).first()).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: new RegExp(`Make the bill for ${patient}`) }).click();
  await page.waitForLoadState("networkidle");
  // Only today's payment is ticked.
  await expect(page.getByRole("checkbox", { name: /payment 1 of 3/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /payment 2 of 3/ })).not.toBeChecked();
  await fits(page);
  await page.getByRole("button", { name: "Make the bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Treatment plan" })).toBeVisible();

  await as(page, "nurse");
  await open(page, planUrl);
  await page.getByRole("button", { name: "Mark as done : session 1" }).click();
  await expect(page.getByText("1 of 6 sessions done")).toBeVisible();
});

test("stopping leaves only what was received to pay", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, planUrl);
  await confirm(page, "Stop the plan", "Stop the plan", "Moves to Buchanan");
  await expect(page.getByText("Moves to Buchanan")).toBeVisible();
  // One session of $20 was received and $44 is on the bill.
  await expect(page.getByRole("note")).toContainText("US$24.00 on the bill was not received");
  await fits(page);
  await open(page, "/plans?tab=over");
  await expect(page.getByRole("row", { name: new RegExp(patient) })).toContainText("Stopped");

  // The plan is not a page for the lab or the pharmacist.
  for (const role of ["lab", "pharmacist"] as const) {
    await as(page, role);
    expect((await page.goto("/plans"))?.status(), role).toBe(404);
    expect((await page.goto(planUrl))?.status(), role).toBe(404);
  }
});
