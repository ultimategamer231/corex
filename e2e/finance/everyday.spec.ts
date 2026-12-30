// Everyday money (docs/finance-plan.md, block F4): split costs with several photos, correcting,
// moving money between currencies, money given to staff (FIN-72), statements of customers.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const photo = (name: string) => ({ name, mimeType: "image/png", buffer: PNG });
const STAFF = "Fatu Kamara";
// A second try starts with new names.
const run = Date.now().toString(36);

async function fitsEverywhere(page: Page, shot?: [Parameters<typeof saveScreenshot>[1], string]) {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (shot && (width === 390 || width === 1440))
      await saveScreenshot(page, shot[0], `${shot[1]}-${width}`);
  }
}

test("a cost is split over two things, with two photos and somebody new", async ({
  page,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, "/transactions/new?type=expense");
  const form = page.getByRole("form", { name: "Write down money out" });
  await form.getByRole("textbox", { name: "Amount" }).fill("430.50");
  await form.getByRole("combobox", { name: "Paid from" }).selectOption({ label: "Cash box (USD)" });
  await form
    .getByRole("combobox", { name: "What it was for" })
    .selectOption({ label: "Office supplies" });
  await form.getByRole("button", { name: "Split over more than one" }).click();
  // The first part has the whole amount until something is taken off it.
  await expect(form.getByLabel("Amount of part 1")).toHaveValue("430.50");
  await form.getByLabel("Amount of part 1").fill("400");
  await expect(form.getByText("US$30.50 is still to be split.")).toBeVisible();
  await form.getByLabel("Part 2", { exact: true }).selectOption({ label: "Transport and travel" });
  await form.getByLabel("Amount of part 2").fill("31");
  await expect(form.getByText(/US\$0\.50 more than the whole/)).toBeVisible();
  await form.getByRole("button", { name: "Save US$430.50" }).click();
  await expect(form.getByText("The parts have to make the whole amount").first()).toBeVisible();
  await form.getByLabel("Amount of part 2").fill("30.50");

  await form.getByRole("combobox", { name: "Paid to" }).selectOption({ label: "Someone new" });
  await form.getByRole("textbox", { name: "Their name" }).fill(`Sinkor Stationery ${run}`);
  await form.getByLabel("Receipt photo", { exact: true }).setInputFiles(photo("one.png"));
  await form.getByLabel("Receipt photo, page 2").setInputFiles(photo("two.png"));
  await expect(form.getByRole("img")).toHaveCount(2);
  await fitsEverywhere(page, [testInfo, "finance-split"]);

  await form.getByRole("button", { name: "Save US$430.50" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open photo/ })).toHaveCount(2);
  await expect(page.getByRole("listitem").filter({ hasText: "Transport" })).toContainText("30.50");
  await fitsEverywhere(page, [testInfo, "finance-entry"]);

  // Correcting keeps both, and the photos.
  await page.getByRole("link", { name: "Correct", exact: true }).click();
  const again = page.getByRole("form", { name: "Correct this entry" });
  await expect(again.getByRole("textbox", { name: "Amount", exact: true })).toHaveValue("430.50");
  await expect(again.getByText("The 2 photos stay.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await again.getByRole("textbox", { name: "Amount", exact: true }).fill("431");
  await again.getByLabel("Amount of part 1").fill("400.50");
  await again.getByRole("button", { name: "Save the correction" }).click();
  await expect(again.getByText("Say why")).toBeVisible();
  await again.getByLabel("Why is it corrected?").fill("Read the receipt again");
  await again.getByRole("button", { name: "Save the correction" }).click();
  await expect(page.getByText(/^Corrected\. The old entry/)).toBeVisible();
  await expect(page.getByText("US$431.00")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Open photo/ })).toHaveCount(2);
  await page.getByRole("link", { name: "See the earlier entry" }).click();
  await expect(page.getByText("Read the receipt again")).toBeVisible();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("money moves between two currencies, with a fee", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/transactions/new?type=transfer");
  const form = page.getByRole("form");
  await form.getByLabel(/^From/).selectOption({ label: "Bank account (USD) (USD)" });
  await form.getByLabel(/^To/).selectOption({ label: "Mobile money (LRD) (LRD)" });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill("100");
  await form.getByLabel(/^Fee/).fill("1.50");
  await form.getByRole("button", { name: "Save US$100.00" }).click();
  await expect(form.getByText("Enter how much arrived")).toBeVisible();
  await form.getByLabel("How much arrived, in LRD").fill("19,050");
  await form.getByRole("button", { name: "Save US$100.00" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("L$19,050.00")).toBeVisible();
  await expect(page.getByText("US$1.50")).toBeVisible();
});

test("money given to staff stays open until receipts and change come back (FIN-72)", async ({
  browser,
}, testInfo) => {
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();
  const [office, staff] = await Promise.all([visitor(), visitor()]);
  await Promise.all([signInAs(office, "accountant"), signInAs(staff, "staff")]);
  await open(office, "/transactions/new?type=give");
  const give = office.getByRole("form", { name: "Give money to staff" });
  const people = give.getByRole("combobox", { name: "Given to" });
  await people.selectOption({ label: STAFF });
  await give
    .getByRole("combobox", { name: "Taken from" })
    .selectOption({ label: "Cash box (USD)" });
  await give.getByRole("textbox", { name: "Amount" }).fill("50");
  await give.getByLabel("What to buy").fill("Tyres");
  await give.getByRole("button", { name: "Save US$50.00" }).click();
  await expect(office.getByText("Money given.")).toBeVisible();

  await open(staff, "/");
  const held = staff.getByRole("region", { name: "Money you hold" });
  await expect(held).toContainText("US$50.00");
  await held.getByRole("link", { name: /^Add a receipt/ }).click();
  const receipt = staff.getByRole("form", { name: "Write down money out" });
  await staff.waitForLoadState("networkidle");
  await receipt.getByRole("textbox", { name: "Amount" }).fill("42");
  await receipt
    .getByRole("combobox", { name: "What it was for" })
    .selectOption({ label: "Transport and travel" });
  await receipt.getByRole("button", { name: "Save US$42.00" }).click();
  await expect(staff.getByText("Saved.", { exact: true })).toBeVisible();

  await open(office, "/accounts");
  const list = office.getByRole("region", { name: "Money with staff" });
  const row = list.getByRole("listitem").filter({ hasText: STAFF });
  await expect(row).toContainText("US$8.00");
  await fitsEverywhere(office, [testInfo, "finance-staff-money"]);
  await row.getByRole("link", { name: /^Change came back/ }).click();
  const back = office.getByRole("form");
  await office.waitForLoadState("networkidle");
  await back.getByLabel(/^To/).selectOption({ label: "Cash box (USD)" });
  await back.getByRole("textbox", { name: "Amount", exact: true }).fill("8");
  await back.getByRole("button", { name: "Save US$8.00" }).click();
  await expect(office.getByText("Saved.", { exact: true })).toBeVisible();
  await open(office, "/accounts");
  await expect(list.getByRole("listitem").filter({ hasText: STAFF })).toHaveCount(0);
});

test("a customer has a page with a statement, on paper and in Excel too", async ({
  page,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, "/counterparties/new");
  const form = page.getByRole("form", { name: "Add a customer or supplier" });
  await form.getByRole("button", { name: "Add a customer or supplier" }).click();
  await expect(form.getByText("Enter the name")).toBeVisible();
  const name = `Duala Market ${run}`;
  await form.getByLabel(/^Name/).fill(name);
  await form.getByLabel(/^Kind/).selectOption("Customer");
  await form.getByLabel("Email").fill("shop@example.com");
  await form.getByLabel("Tax number").fill("TIN-500");
  await form.getByRole("button", { name: "Add a customer or supplier" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Nothing was bought or paid yet.")).toBeVisible();
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await page.waitForLoadState("networkidle");
  const change = page.getByRole("form", { name: `Change ${name}` });
  await change.getByLabel("Phone").fill("0770 111 222");
  await change.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("0770 111 222")).toBeVisible();

  await page.getByRole("link", { name: "New invoice" }).click();
  await page.waitForLoadState("networkidle");
  const create = page.getByRole("form", { name: "New invoice" });
  await expect(create.getByLabel("Customer").locator("option:checked")).toHaveText(name);
  await create.getByRole("button", { name: "Create draft" }).click();
  await page.waitForLoadState("networkidle");
  const line = page.getByRole("form", { name: "Add a line" });
  await line.getByLabel("Description").fill("Rice");
  await line.getByLabel("Unit price (USD)").fill("75.25");
  await line.getByRole("button", { name: "Add line" }).click();
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("US$75.25");
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Invoice INV-/ })).toBeVisible();

  await open(page, `/counterparties?name=${encodeURIComponent(name)}`);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("US$75.25");
  await page.getByRole("link", { name }).click();
  const statement = page.getByRole("region", { name: `Statement of ${name}, USD` }).first();
  await expect(
    statement.getByRole("row", { name: /^Open at the end|Open at the end/ }),
  ).toContainText("US$75.25");
  await fitsEverywhere(page, [testInfo, "finance-statement"]);
  for (const [link, type] of [
    ["Download PDF", "application/pdf"],
    ["Download Excel", "spreadsheetml"],
  ] as const) {
    const file = await page.request.get(
      (await page.getByRole("link", { name: link }).getAttribute("href")) ?? "",
    );
    expect(file.headers()["content-type"]).toContain(type);
  }

  // Staff see how to reach a customer, but not what they owe.
  const id = new URL(page.url()).pathname;
  await page.context().clearCookies();
  await signInAs(page, "staff");
  await open(page, id);
  await expect(page.getByText("0770 111 222")).toBeVisible();
  await expect(page.getByText("US$75.25")).toHaveCount(0);
  expect((await page.request.get(`${id}/export`)).status()).toBe(404);
});
