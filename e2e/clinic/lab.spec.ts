// The lab (docs/clinic-plan.md, H4): normal values the lab sets itself, a test asked for in
// a visit, a result with low and high, a correction next to it (CLN-17), and who may read it
// (CLN-18). Leaves no test open, so the lab can be switched off again.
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
const last = `Lab${suffix}`;
const patient = `Garmai ${last}`;
const code = suffix.toUpperCase().slice(-6);
const blood = `Blood count ${suffix}`;
const stool = `Stool look ${suffix}`;
let visitUrl = "";
let testUrl = "";
let patientUrl = "";

// A 1x1 PNG, as a photo of the machine's paper.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function as(page: Page, role: Parameters<typeof signInAs>[1]) {
  await page.context().clearCookies();
  await signInAs(page, role);
}
const lab = (page: Page) => page.getByRole("region", { name: "Lab tests" });
const detail = (page: Page) => page.getByRole("region", { name: blood });

async function fits(page: Page) {
  for (const width of [390, 1440]) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

async function ask(page: Page, name: string, note?: string) {
  const form = page.getByRole("form", { name: "Ask for a test" });
  const select = form.getByRole("combobox", { name: "Ask for a test" });
  const label = (await select.getByRole("option").allTextContents()).find((t) =>
    t.startsWith(name),
  );
  await select.selectOption({ label: label ?? "" });
  if (note) await form.getByRole("textbox", { name: "For the lab" }).fill(note);
  await form.getByRole("button", { name: "Send to the lab" }).click();
}

test("the Admin prices the tests and the Lab writes its normal values", async ({ page }) => {
  await signInAs(page, "admin");
  for (const [name, letter] of [
    [blood, "B"],
    [stool, "S"],
  ] as const) {
    await open(page, "/settings?tab=prices");
    const form = page.getByRole("form", { name: "Add a service" });
    await form.getByRole("textbox", { name: "Name" }).fill(name);
    await form.getByRole("textbox", { name: "Code" }).fill(`${letter}${code}`);
    await form.getByRole("combobox", { name: "Kind" }).selectOption("lab");
    await form.getByRole("textbox", { name: "Price" }).fill("8");
    await form.getByRole("button", { name: "Add to the price list" }).click();
    await expect(form.getByText(`${name} added to the price list.`)).toBeVisible();
  }

  await as(page, "lab");
  await open(page, "/lab/tests");
  await page.getByRole("link", { name: new RegExp(blood) }).click();
  await expect(page.getByRole("heading", { name: blood })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "What this test measures" });
  await form
    .getByRole("combobox", { name: "Start from a common test" })
    .selectOption({ label: "Full blood count" });
  await expect(form.getByRole("textbox", { name: "What is measured" })).toHaveCount(4);
  await form.getByRole("button", { name: "Remove row 4" }).click();
  // A mistake is named with its row, and nothing is lost.
  const from = form.getByRole("textbox", { name: "Normal for women, when different: from, row 1" });
  await from.fill("20");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Row 1: The first normal value is above the second.")).toBeVisible();
  await from.fill("12");
  await fits(page);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Saved. New results use this.")).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(blood) })).toContainText("3 rows");
});

test("the Doctor asks for a test in the visit", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Garmai");
  await form.getByRole("textbox", { name: "Last name" }).fill(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByLabel("Date of birth").fill("1992-04-10");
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
  await ask(page, blood, "Very pale");
  await expect(
    lab(page).getByText("The lab has it, and the cashier can take the money."),
  ).toBeVisible();
  await expect(lab(page).getByText("To pay at the cashier, sample not taken yet")).toBeVisible();
  // Not twice in one visit.
  await ask(page, blood);
  await expect(lab(page).getByText("This test is already asked for in this visit")).toBeVisible();
  await ask(page, stool);
  await expect(lab(page).getByRole("listitem")).toHaveCount(2);
  await fits(page);
  await confirm(page, `Take off : ${stool}`, "Take off", "Not needed");
  await expect(lab(page).getByRole("listitem")).toHaveCount(1);
  // The tests are not in the list of services as well.
  await expect(page.getByRole("region", { name: "Services" })).toContainText(
    "Nothing ordered in this visit.",
  );
});

test("the Lab sends a result, then corrects it", async ({ page }) => {
  await signInAs(page, "lab");
  await open(page, `/lab?tab=all&q=${last}`);
  await page
    .getByRole("row", { name: new RegExp(blood) })
    .getByRole("link")
    .click();
  await page.waitForURL(/open=/);
  await page.waitForLoadState("networkidle");
  testUrl = new URL(page.url()).pathname + new URL(page.url()).search;
  await expect(detail(page)).toContainText("Female, 34 years");
  await expect(detail(page)).toContainText("From the doctor: Very pale");
  await expect(detail(page)).toContainText("Not paid yet.");
  await detail(page).getByRole("button", { name: "Sample taken" }).click();
  await expect(detail(page).getByRole("button", { name: "Not taken after all" })).toBeVisible();

  const form = page.getByRole("form", { name: "Result" });
  await form.getByRole("textbox", { name: "Hemoglobin (g/dL)" }).fill("10.8");
  await expect(form.getByText("Normal 12 to 15.5. Low")).toBeVisible();
  await form.getByRole("textbox", { name: /White cells/ }).fill("7,2");
  await expect(form.getByText("Use a number, such as 10.8")).toBeVisible();
  await form.getByRole("textbox", { name: /White cells/ }).fill("7.2");
  await form
    .getByLabel("Photo or PDF")
    .setInputFiles({ name: "machine.png", mimeType: "image/png", buffer: PNG });
  await fits(page);
  await form.getByRole("button", { name: /^Send to / }).click();
  await expect(detail(page).getByText("Not read yet.")).toBeVisible();
  await expect(detail(page).getByRole("link", { name: /^Photo from/ })).toBeVisible();

  await detail(page).getByText("Correct this result").click();
  const correct = page.getByRole("form", { name: "Correct the result" });
  await expect(correct.getByRole("textbox", { name: "Hemoglobin (g/dL)" })).toHaveValue("10.8");
  await correct.getByRole("textbox", { name: "Hemoglobin (g/dL)" }).fill("8.8");
  await correct.getByRole("button", { name: "Send the correction" }).click();
  await expect(correct.getByText("Write what was wrong.")).toBeVisible();
  await correct.getByRole("textbox", { name: "What was wrong" }).fill("Wrong tube");
  await correct.getByRole("button", { name: "Send the correction" }).click();
  await expect(detail(page).getByText("Corrected: Wrong tube")).toBeVisible();
  await detail(page).getByText("What was sent before").click();
  await expect(detail(page)).toContainText("10.8 g/dL");
  await fits(page);
  const pdf = await page.request.get(
    (await detail(page)
      .getByRole("link", { name: /Print the result/ })
      .getAttribute("href")) ?? "",
  );
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});

test("the Doctor reads it in the visit, the Nurse sees only that it is there (CLN-18)", async ({
  page,
}) => {
  await signInAs(page, "nurse");
  await open(page, visitUrl);
  await expect(lab(page)).toContainText("Result ready");
  await expect(page.getByText("8.8 g/dL")).toHaveCount(0);

  await as(page, "clinician");
  await open(page, "/lab");
  await expect(page.getByRole("region", { name: "New results" })).toContainText(patient);
  await open(page, visitUrl);
  await expect(lab(page)).toContainText("8.8 g/dL");
  await expect(lab(page).getByText("Low", { exact: true }).first()).toBeVisible();
  await fits(page);
  await lab(page)
    .getByRole("button", { name: /^Mark as read/ })
    .click();
  await expect(lab(page).getByRole("button", { name: /^Mark as read/ })).toHaveCount(0);
  await open(page, patientUrl);
  const results = page.getByRole("region", { name: "Lab results" });
  await expect(results).toContainText(blood);
  await results.getByText("See the result").click();
  await expect(results).toContainText("8.8 g/dL");
  await expect(results).toContainText("Read by");
});

test("nobody else opens a result", async ({ page }) => {
  const id = new URLSearchParams(testUrl.split("?")[1]).get("open") ?? "";
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  for (const role of ["admin", "nurse", "receptionist", "cashier"] as const) {
    await as(page, role);
    expect((await page.goto(testUrl))?.status(), role).toBe(404);
    expect((await page.request.get(`/lab/${id}/print`)).status(), role).toBe(404);
    if (role === "admin") {
      await open(page, "/lab/tests");
      await expect(page.getByRole("form", { name: "Move a service to the lab" })).toBeVisible();
    }
    if (role === "nurse" || role === "receptionist") {
      await open(page, patientUrl);
      await expect(page.getByRole("region", { name: "Lab results" })).toHaveCount(0);
    }
  }
});
