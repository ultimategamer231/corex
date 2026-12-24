// The pharmacy (docs/clinic-plan.md, H9): a delivery comes in, the Admin sets the price, the
// doctor writes, the pharmacist prepares, the cashier takes the money, and only then the
// medicine leaves the shelf. The bill never names it, and the Admin never sees who got it.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const suffix = Date.now().toString(36);
const patient = `Hawa Phar${suffix}`;
const medicine = `Amoxiphar ${suffix} 500 mg`;
const dayAt = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
let medicineUrl = "";
let visitUrl = "";
let counterUrl = "";

async function as(page: Page, role: Parameters<typeof signInAs>[1]) {
  await page.context().clearCookies();
  await signInAs(page, role);
}

async function fits(page: Page) {
  for (const width of [390, 1440]) {
    await setWidth(page, width);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

test("the Pharmacist adds a medicine and what the supplier brought", async ({ page }) => {
  test.setTimeout(90_000);
  await signInAs(page, "pharmacist");
  await expect(page.getByRole("region", { name: "Next at the pharmacy" })).toBeVisible();
  await open(page, "/pharmacy/stock");
  const add = page.getByRole("form", { name: "Add a medicine" });
  await add.getByLabel(/Medicine and strength/).fill(medicine);
  await add.getByRole("combobox", { name: /One is a/ }).selectOption("Capsule");
  await add.getByLabel(/Order again at/).fill("50");
  await add.getByRole("button", { name: "Add the medicine" }).click();
  await expect(add.getByText(`${medicine} is on the list.`)).toBeVisible();
  await open(page, `/pharmacy/stock?q=${suffix}`);
  await page.getByRole("link", { name: medicine }).click();
  await expect(page.getByRole("heading", { level: 1, name: medicine })).toBeVisible();
  medicineUrl = new URL(page.url()).pathname;
  await expect(page.getByText("Nothing is left.")).toBeVisible();
  // Prices are the Admin's.
  await expect(page.getByRole("form", { name: "Set the price" })).toHaveCount(0);

  await page.getByRole("link", { name: "Add a delivery" }).click();
  const form = page.getByRole("form", { name: "Add a delivery" });
  await expect(form).toBeVisible();
  await page.waitForLoadState("networkidle");
  await form.getByLabel("Supplier").fill("Test supplier");
  // Two batches; the second, which ends first, is given first.
  await form.getByLabel(/How many/).fill("40");
  await form.getByLabel(/Can be used until/).fill(dayAt(400));
  await form.getByLabel("Batch number").fill("LATE1");
  await form.getByRole("button", { name: "Another medicine" }).click();
  const second = form.getByRole("group", { name: "Medicine 2" });
  await second.getByLabel(/How many/).fill("30");
  await second.getByLabel(/Can be used until/).fill(dayAt(30));
  await second.getByLabel("Batch number").fill("SOON1");
  await fits(page);
  await form.getByRole("button", { name: "Put it in the stock" }).click();
  await expect(second.getByText("Choose a medicine")).toBeVisible();
  const [value] = await form
    .getByLabel(/^Medicine/)
    .evaluateAll((all) => all.map((s) => (s as HTMLSelectElement).value));
  await second.getByRole("combobox").selectOption(value ?? "");
  await form.getByRole("button", { name: "Put it in the stock" }).click();
  await expect(page.getByText("The delivery is in the stock.")).toBeVisible();
  // Ready for the next delivery: one empty line.
  await expect(form.getByLabel(/How many/)).toHaveCount(1);
  await expect(form.getByLabel(/How many/)).toHaveValue("");
  await open(page, medicineUrl);
  await expect(page.getByText("30 capsules on paper")).toBeVisible();
  await expect(page.getByText("40 capsules on paper")).toBeVisible();
  await fits(page);
});

test("the Admin sets the price and never sees who gets what (CLN-01)", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/pharmacy");
  await expect(page).toHaveURL(/\/pharmacy\/stock$/);
  for (const path of ["/pharmacy/given", "/pharmacy/ward", "/pharmacy/delivery"])
    expect((await page.goto(path))?.status()).toBe(404);
  await open(page, medicineUrl);
  await expect(page.getByRole("form", { name: "Count this medicine" })).toHaveCount(0);
  const price = page.getByRole("form", { name: "Set the price" });
  await price.getByLabel(/Price for one/).fill("ten");
  await price.getByRole("button", { name: "Save the price" }).click();
  await expect(price.getByText(/Enter a price like/)).toBeVisible();
  await price.getByLabel(/Price for one/).fill("0.10");
  await price.getByRole("button", { name: "Save the price" }).click();
  await expect(page.getByText(/^Price saved/)).toBeVisible();
  await fits(page);
});

test("the Doctor writes a prescription for a patient with an allergy", async ({ page }) => {
  test.setTimeout(90_000);
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Hawa");
  await form.getByRole("textbox", { name: "Last name" }).fill(`Phar${suffix}`);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("yes");
  await form.getByRole("textbox", { name: "Allergy details" }).fill("Aspirin");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(/Patient registered as PT-/)).toBeVisible();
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
  await page.waitForLoadState("networkidle");
  const section = page.getByRole("region", { name: "Prescription" });
  const add = section.getByRole("form", { name: "Add a medicine" });
  for (const name of [medicine, `Rare drops ${suffix}`]) {
    await add.getByLabel(/Medicine and strength/).fill(name);
    await add.getByRole("textbox", { name: "How much" }).fill("1 capsule");
    await add.getByLabel(/How often/).fill("Three times a day");
    await add.getByLabel(/days/i).fill("5");
    const seen = add.getByRole("checkbox");
    if (await seen.count()) await seen.check();
    await add.getByRole("button", { name: "Add the medicine" }).click();
    await expect(section.getByText(name).first()).toBeVisible();
    await expect(add.getByLabel(/Medicine and strength/)).toHaveValue("");
  }
  await fits(page);
});

test("the Pharmacist prepares it, and the patient pays first (CLN-28)", async ({ page }) => {
  await signInAs(page, "pharmacist");
  await open(page, "/pharmacy");
  await page
    .getByRole("link", { name: new RegExp(patient) })
    .or(page.getByRole("heading", { name: patient }))
    .first()
    .click();
  const card = page.getByRole("region", { name: patient });
  await expect(card).toBeVisible();
  await page.waitForLoadState("networkidle");
  counterUrl = new URL(page.url()).pathname + new URL(page.url()).search;
  await expect(card.getByRole("note")).toContainText("Aspirin");
  const form = card.getByRole("form", { name: "Prepare the medicines" });
  // Found by its name on the shelf, and counted: 1 x 3 x 5.
  const line = form.getByRole("group", { name: medicine });
  await expect(line.getByLabel(/How many/)).toHaveValue("15");
  await expect(form.getByText("US$1.50")).toBeVisible();
  await form
    .getByRole("group", { name: `Rare drops ${suffix}` })
    .getByLabel(/Give/)
    .selectOption("elsewhere");
  await fits(page);
  await form.getByRole("button", { name: "Prepare" }).click();
  await expect(form.getByText(/Check the allergies first/)).toBeVisible();
  await form.getByRole("checkbox", { name: /I checked the allergies/ }).check();
  await form.getByRole("button", { name: "Prepare" }).click();
  await expect(card.getByText("US$1.50, waits for the cashier")).toBeVisible();
  await expect(card.getByRole("button", { name: "Given to the patient" })).toHaveCount(0);
  await fits(page);

  await as(page, "cashier");
  await open(page, "/billing");
  await page
    .getByRole("region", { name: "Waiting to pay" })
    .getByRole("listitem")
    .filter({ hasText: patient })
    .getByRole("link", { name: /Make the bill/ })
    .click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Make the bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. \d+$/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Medicine from the pharmacy").first()).toBeVisible();
  await expect(page.getByText(medicine)).toHaveCount(0);
  const pay = page.getByRole("form", { name: "Record a payment" });
  await pay.getByRole("button", { name: "Take the payment" }).click();
  await expect(page.getByText(/Payment recorded\. Receipt RCT-\d{6} is ready\./)).toBeVisible();
  expect((await page.goto("/pharmacy"))?.status()).toBe(404);
});

test("the medicine leaves the shelf, comes back after a mistake and goes again", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, "pharmacist");
  await open(page, counterUrl);
  const card = page.getByRole("region", { name: patient });
  await expect(card.getByText("Paid, US$1.50")).toBeVisible();
  await fits(page);
  await card.getByRole("button", { name: "Given to the patient" }).click();
  await expect(page.getByText("This patient is done")).toBeVisible();
  await open(page, medicineUrl);
  // From the batch that ends first.
  await expect(page.getByText("15 capsules on paper")).toBeVisible();
  await expect(page.getByText("40 capsules on paper")).toBeVisible();

  await open(page, "/pharmacy/given");
  await fits(page);
  await confirm(page, `Undo : ${medicine}`, "Undo", "The patient left without it");
  await open(page, medicineUrl);
  await expect(page.getByText("30 capsules on paper")).toBeVisible();
  // It is still paid, so it can be given at once.
  await open(page, counterUrl);
  await card.getByRole("button", { name: "Given to the patient" }).click();
  await expect(page.getByText("This patient is done")).toBeVisible();

  await as(page, "clinician");
  await open(page, visitUrl);
  const section = page.getByRole("region", { name: "Prescription" });
  await expect(section.getByRole("listitem").filter({ hasText: medicine })).toContainText("Given");
  await expect(section.getByRole("listitem").filter({ hasText: "Rare drops" })).toContainText(
    "elsewhere",
  );
});

test("a count that differs needs a reason, and the Admin reads it (CLN-26)", async ({ page }) => {
  await signInAs(page, "pharmacist");
  await open(page, medicineUrl);
  const count = page.getByRole("form", { name: "Count this medicine" });
  await count
    .getByLabel(/Counted/)
    .first()
    .fill("13");
  await count
    .getByLabel(/Counted/)
    .nth(1)
    .fill("40");
  await count.getByRole("button", { name: "Save the count" }).click();
  await expect(count.getByText("The number differs. Write why.")).toBeVisible();
  await count.getByLabel("Reason").fill(`Two fell ${suffix}`);
  await count.getByRole("button", { name: "Save the count" }).click();
  await expect(page.getByText("Counted: 2 fewer than before. The Admin sees it.")).toBeVisible();
  await expect(page.getByText("13 capsules on paper")).toBeVisible();

  await as(page, "admin");
  await open(page, "/pharmacy/changes");
  await expect(page.getByRole("row").filter({ hasText: medicine })).toContainText(
    `Two fell ${suffix}`,
  );
  await expect(page.getByText(patient)).toHaveCount(0);
  await fits(page);
});

test("the ward page of the pharmacy fits", async ({ page }) => {
  await signInAs(page, "pharmacist");
  await open(page, "/pharmacy/ward");
  await expect(
    page.getByRole("heading", { level: 1, name: "Medicines for the wards" }),
  ).toBeVisible();
  await fits(page);
});

// Here and last, because it switches the pharmacy off for a moment.
test("the Admin switches a feature off and on, and asks Corex for one (CLN-09)", async ({
  page,
}) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=features");
  const pharmacy = page.getByRole("switch", { name: "Pharmacy stock" });
  await expect(pharmacy).toHaveAttribute("aria-checked", "true");
  await pharmacy.click();
  await expect(pharmacy).toHaveAttribute("aria-checked", "false");
  // The switch moves at once; the server answers a moment later.
  await expect(pharmacy).toHaveAttribute("aria-busy", "false");
  // Saved, and the role that works with it is no longer offered.
  await open(page, "/settings?tab=users");
  const role = page
    .getByRole("form", { name: "Add a user" })
    .getByRole("combobox", { name: "Role" });
  await expect(role.getByRole("option", { name: "Pharmacist" })).toHaveCount(0);
  await expect(role.getByRole("option", { name: "Lab" })).toHaveCount(1);
  await open(page, "/settings?tab=features");
  await expect(pharmacy).toHaveAttribute("aria-checked", "false");
  await pharmacy.click();
  await expect(pharmacy).toHaveAttribute("aria-checked", "true");
  await expect(pharmacy).toHaveAttribute("aria-busy", "false");
  // A feature that needs another one waits for it.
  const booking = page.getByRole("switch", { name: "Online booking" });
  const deposit = page.getByRole("switch", { name: "Booking deposit" });
  await booking.click();
  await expect(deposit).toBeDisabled();
  await booking.click();
  await expect(deposit).toBeEnabled();
  await expect(deposit).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "SMS messages" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Ask Corex about SMS messages/ })).toBeVisible();
});
