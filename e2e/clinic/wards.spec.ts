// Wards and beds (docs/clinic-plan.md, H7): the Admin sets up a ward, a doctor asks for a bed
// (its reason is private, CLN-01), the front desk gives it (CLN-23), the cashier takes a deposit and bills the night
// (CLN-24), and the bed is cleaned after the patient has left (CLN-25).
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
const patient = `Fatu Ward${suffix}`;
const ward = `Ward ${suffix}`;
// Letters only: the beds are called after them.
const letters = [...suffix.slice(-3)]
  .map((c) => String.fromCharCode(65 + (Number.parseInt(c, 36) % 26)))
  .join("")
  .concat("Z");
const secret = "Sleeps badly after a stroke";
let visitUrl = "";
let stayUrl = "";
let patientUrl = "";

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

/** Chooses a bed by its name; the list shows it under its ward. */
async function chooseBed(form: ReturnType<Page["getByRole"]>, label: string, bed: string) {
  await form.getByRole("combobox", { name: label }).selectOption({ label: bed });
}

test("the Admin adds a ward, its beds and what a night costs", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=wards");
  const add = page.getByRole("form", { name: "Add a ward" });
  await add.getByRole("textbox", { name: "Name" }).fill(ward);
  await add
    .getByRole("combobox", { name: "One night costs" })
    .selectOption({ label: "Night in a ward, US$20.00" });
  await add.getByRole("button", { name: "Add the ward" }).click();
  const panel = page.getByRole("region", { name: ward });
  await expect(panel).toContainText("0 beds");
  await panel.getByText("Add or change beds").click();
  const beds = page.getByRole("form", { name: `Add beds to ${ward}` });
  await beds.getByRole("textbox", { name: "Letters" }).fill("A1");
  await beds.getByRole("textbox", { name: "How many" }).fill("3");
  await beds.getByRole("button", { name: "Add beds" }).click();
  await expect(beds.getByText("Enter one to four letters")).toBeVisible();
  await beds.getByRole("textbox", { name: "Letters" }).fill(letters);
  await beds.getByRole("textbox", { name: "How many" }).fill("3");
  await beds.getByRole("button", { name: "Add beds" }).click();
  await expect(panel.getByRole("list", { name: `Beds of ${ward}` })).toContainText(`${letters}3`);
  // One is broken: it stays on the list and is not offered.
  const change = page.getByRole("form", { name: `Change a bed in ${ward}` });
  await change.getByRole("combobox", { name: "Bed" }).selectOption({ label: `${letters}3` });
  await change.getByRole("textbox", { name: "Name" }).fill(`${letters}3`);
  await change.getByRole("combobox", { name: "In use" }).selectOption("no");
  await change.getByRole("button", { name: "Save the bed" }).click();
  await expect(panel).toContainText(`${letters}3, not used`);
  await fits(page);
});

test("a Doctor asks for a bed and reception never reads why (CLN-01)", async ({ page }) => {
  test.setTimeout(90_000);
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Fatu");
  await form.getByRole("textbox", { name: "Last name" }).fill(`Ward${suffix}`);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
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
  await page.waitForLoadState("networkidle");
  const section = page.getByRole("region", { name: "Wards" });
  await section.getByText("Ask for a bed").first().click();
  const ask = page.getByRole("form", { name: "Ask for a bed" });
  await ask.getByRole("combobox", { name: "Ward" }).selectOption({ label: `${ward}, 2 free` });
  await ask.getByRole("textbox", { name: "Why the patient stays" }).fill(secret);
  await fits(page);
  await ask.getByRole("button", { name: "Ask for a bed" }).click();
  await expect(section).toContainText(`Waiting for a bed, ${ward}`);
  // The visit stays open while the patient is in a ward.
  await expect(page.getByRole("button", { name: "Close visit" })).toHaveCount(0);
  await section.getByRole("link", { name: "Open the stay" }).click();
  await expect(page.getByText(secret)).toBeVisible();
  stayUrl = new URL(page.url()).pathname;

  await as(page, "receptionist");
  await open(page, stayUrl);
  await expect(page.getByRole("heading", { level: 1, name: patient })).toBeVisible();
  await expect(page.getByText(secret)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the visit" })).toHaveCount(0);
});

test("the front desk gives a bed and moves the patient (CLN-23)", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/wards");
  await page.getByRole("link", { name: `Choose a bed for ${patient}` }).click();
  const give = page.getByRole("form", { name: `Choose a bed for ${patient}` });
  await expect(give).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The broken bed is not in the list.
  await expect(give.getByRole("option", { name: `${letters}3` })).toHaveCount(0);
  await chooseBed(give, "Bed", `${letters}1`);
  await fits(page);
  await give.getByRole("button", { name: "Give this bed" }).click();
  const panel = page.getByRole("region", { name: ward });
  await expect(panel).toContainText("1 of 2 beds in use");
  await expect(panel).toContainText("Day 1");

  await open(page, stayUrl);
  const move = page.getByRole("form", { name: "Move to another bed" });
  await chooseBed(move, "New bed", `${letters}2`);
  await move.getByRole("textbox", { name: "Why" }).fill("Closer to the nurse");
  await move.getByRole("button", { name: "Move the patient" }).click();
  await expect(page.getByText("Moved: Closer to the nurse")).toBeVisible();
  await expect(page.getByRole("region", { name: "Beds" }).getByRole("listitem")).toHaveCount(2);
  await fits(page);
  // Nobody can give away a bed that is not clean yet.
  await open(page, "/wards");
  await expect(panel).toContainText("Being cleaned");
  await panel.getByRole("button", { name: `It is clean : bed ${letters}1` }).click();
  await expect(panel).not.toContainText("Being cleaned");
});

test("the Cashier takes a deposit and prints the receipt", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, "/billing");
  const row = page
    .getByRole("region", { name: "In the wards" })
    .getByRole("listitem")
    .filter({ hasText: patient });
  await expect(row).toContainText(`Bed ${letters}2, day 1`);
  await row.getByRole("link", { name: `Take a deposit from ${patient}` }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Take a deposit" });
  await form.getByRole("textbox", { name: "Amount received" }).fill("50");
  await form.getByRole("combobox", { name: "Paid by" }).selectOption("mobile_money");
  await form.getByRole("button", { name: "The money is here" }).click();
  await expect(form.getByText("Type the reference of the payment")).toBeVisible();
  await form.getByRole("textbox", { name: "Reference" }).fill(`OM-${suffix}`);
  await fits(page);
  await form.getByRole("button", { name: "The money is here" }).click();
  await page.waitForURL(/\/deposits\?tab=confirmed/);
  await expect(page.getByText(/^DEP-\d{6}$/)).toBeVisible();
  await expect(page.getByText("A stay in a ward", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await fits(page);
  const slip = await page.request.get(
    (await page.getByRole("link", { name: /Print the receipt/ }).getAttribute("href")) ?? "",
  );
  expect(slip.headers()["content-type"]).toBe("application/pdf");
  await open(page, "/billing");
  await expect(row).toContainText("Paid in before: US$50.00");

  // The slip is for the cashier only.
  const slipUrl = slip.url();
  await as(page, "receptionist");
  expect((await page.request.get(slipUrl)).status()).toBe(404);
  expect((await page.goto(`/deposits/new?stay=${stayUrl.split("/").pop()}`))?.status()).toBe(404);
});

test("the Doctor lets the patient go, the bed is emptied and the night is billed (CLN-24, CLN-25)", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, "nurse");
  await open(page, stayUrl);
  // A nurse only writes down that somebody walks out.
  await expect(page.getByRole("radio")).toHaveCount(1);
  await as(page, "clinician");
  await open(page, stayUrl);
  await page.getByRole("radio", { name: "Going home" }).check();
  await page
    .getByRole("form", { name: "How is the patient leaving?" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByRole("button", { name: "Not yet, the patient stays" })).toBeVisible();

  await as(page, "receptionist");
  await open(page, stayUrl);
  await fits(page);
  await confirm(page, "The patient has left", "Yes, the bed is empty");
  await expect(page.getByText("This stay is over")).toBeVisible();
  await open(page, "/wards");
  const panel = page.getByRole("region", { name: ward });
  await panel.getByRole("button", { name: `It is clean : bed ${letters}2` }).click();
  await expect(panel).toContainText("0 of 2 beds in use");

  // One night, although the patient came and left on the same day.
  await as(page, "cashier");
  await open(page, "/billing");
  await expect(page.getByRole("region", { name: "In the wards" }).getByText(patient)).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: new RegExp(`Make the bill for ${patient}`) }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(new RegExp(`^${ward}, night of `)).first()).toBeVisible();
  await page.getByRole("button", { name: "Make the bill" }).click();
  await page.waitForURL(/\/billing\/[0-9a-f-]{36}/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("form", { name: "Use the deposit" }).getByRole("button").first().click();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  await as(page, "clinician");
  await open(page, patientUrl);
  await expect(page.getByRole("region", { name: "Stays in a ward" })).toContainText("Went home");
  await open(page, visitUrl);
  await expect(page.getByRole("button", { name: "Close visit" })).toBeVisible();
});

test("the Admin closes the ward again", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=wards");
  await confirm(page, `Close ${ward}`, "Close the ward");
  const panel = page.getByRole("region", { name: ward });
  await expect(panel.getByText("Closed", { exact: true })).toBeVisible();
  await open(page, "/wards");
  await expect(page.getByRole("region", { name: ward })).toHaveCount(0);
  await as(page, "lab");
  expect((await page.goto("/wards"))?.status()).toBe(404);
  expect((await page.goto(stayUrl))?.status()).toBe(404);
});
