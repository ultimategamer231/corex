// Grants: a donor's money is kept apart and followed by its budget (FIN-59, FIN-60), a cost is divided with
// a fixed key (FIN-61), and money with a purpose is not spent on something else by accident (FIN-111).
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { confirm, open, signInAs, withoutTax } from "./helpers";

test.describe.configure({ mode: "serial" });

let run = "";
let bank = "";
let wells = "";
let rent = "";
let address = "";

const fits = async (page: Page, info: TestInfo, name: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, info, `finance-${name}-${width}`);
  }
  await setWidth(page, 1440);
};
const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
/** Lists show ten at a time: on a second run the row can be on a later page. */
const turnTo = (page: Page, name: string) =>
  expect(async () => {
    const row = page.getByRole("row", { name: new RegExp(name) });
    if ((await row.count()) === 0)
      await page.getByRole("link", { name: "Next", exact: true }).click();
    await expect(row.first()).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 20_000 });
const spend = async (page: Page, amount: string, category: string, project?: string) => {
  await open(page, "/transactions/new?type=expense");
  const form = page.getByRole("form", { name: "Write down money out" });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill(amount);
  await form.getByLabel("Paid from").selectOption({ label: `${bank} (USD)` });
  await form.getByLabel("What it was for").selectOption({ label: category });
  if (project) await form.getByLabel("Project").selectOption({ label: project });
  await form.getByLabel("Note").fill(`${category} ${run}`);
  await form.getByRole("button", { name: /^Save/ }).click();
  return form;
};

test("the office writes down a grant with its budget and its own account", async ({
  page,
}, info) => {
  run = Date.now().toString(36).toUpperCase();
  bank = `Wells ${run}`;
  wells = `Clean water ${run}`;
  rent = `Office rent ${run}`;
  await signInAs(page, "accountant");
  await open(page, "/accounts/new");
  const account = page.getByRole("form", { name: "Add an account" });
  await account.getByRole("textbox", { name: "Name" }).fill(bank);
  await account.getByLabel("Kind").selectOption({ label: "Bank" });
  await account.getByRole("button", { name: /^(Save|Add)/ }).click();
  await h1(page, "Cash and bank");

  await open(page, "/grants/new");
  const form = page.getByRole("form", { name: "New grant" });
  await form.getByRole("textbox", { name: "Name", exact: false }).first().fill(wells);
  await form.getByLabel("Number of the donor").fill(`NW-${run}`);
  await form.getByLabel(/^Donor/).selectOption({ index: 1 });
  const typed = form.getByLabel("Name of the donor");
  if (await typed.isVisible()) await typed.fill(`Nordic Water ${run}`);
  await form.getByLabel(/^Agreed amount/).fill("1500");
  await form.getByLabel("Budget line 1").fill("Pumps");
  await form.getByLabel("Amount 1", { exact: true }).fill("1000");
  await form.getByLabel(/^Categories of line 1/).click();
  await form.getByRole("checkbox", { name: "Repairs and cleaning" }).check();
  await expect(form.getByText("US$500.00 still to divide")).toBeVisible();
  await form.getByRole("button", { name: "Add a line" }).click();
  await form.getByLabel("Budget line 2").fill("Office");
  await form.getByLabel("Amount 2", { exact: true }).fill("500");
  await expect(form.getByText("The lines make the whole amount.")).toBeVisible();
  await form.getByLabel("Its own bank account").selectOption({ label: `${bank} (USD)` });
  await fits(page, info, "grant-new");
  await form.getByRole("button", { name: "Save grant" }).click();
  await h1(page, wells);
  address = new URL(page.url()).pathname;
});

test("money of the donor comes in, and its costs find their budget line", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, address);
  await page.getByRole("link", { name: "Write down money received" }).click();
  const form = page.getByRole("form", { name: "Write down money in" });
  await expect(form.getByLabel("Project").locator("option:checked")).toHaveText(wells);
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill("900");
  await form.getByLabel("Paid into").selectOption({ label: `${bank} (USD)` });
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText(/^Saved/).first()).toBeVisible();

  await spend(page, "240.40", "Repairs and cleaning", wells);
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await open(page, address);
  await expect(page.getByText("US$900.00", { exact: true })).toBeVisible();
  await expect(page.getByText("US$600.00 still to come")).toBeVisible();
  await expect(page.getByText("US$1,259.60", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Pumps/ })).toContainText("759.60");
  await fits(page, info, "grant");
});

test("money with a purpose is not spent on something else without the Owner", async ({ page }) => {
  await signInAs(page, "accountant");
  const refused = await spend(page, "100", "Marketing");
  await expect(refused.getByRole("alert")).toContainText("This money has another purpose");
  await expect(refused.getByLabel("Why, and until when")).toHaveCount(0);

  await signInAs(page, "owner");
  const asked = await spend(page, "100", "Marketing");
  await asked.getByLabel("Why, and until when").fill(`Until the next sale, ${run}`);
  await asked.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await open(page, "/grants/money");
  const used = page.getByRole("region", { name: "Allowed for something else" });
  await expect(used).toContainText(`Until the next sale, ${run}`);
  await expect(used).toContainText("US$100.00");
});

test("a shared cost is divided to the cent, and only the part of the grant counts for it", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, "/projects/shared/new");
  const form = page.getByRole("form", { name: "New shared cost" });
  await form.getByLabel(/^Name/).fill(rent);
  await form.getByLabel("Who pays share 1").selectOption({ label: wells });
  await form.getByLabel("Share 1", { exact: true }).fill("1");
  await form.getByLabel("Who pays share 2").selectOption({ label: "Own money" });
  await form.getByLabel("Share 2", { exact: true }).fill("2");
  await expect(form.getByText("33.33%")).toBeVisible();
  await fits(page, info, "shared-new");
  await form.getByRole("button", { name: "Save" }).click();
  await h1(page, rent);
  await expect(page.getByText(`33.33% ${wells}, 66.67% Own money`)).toBeVisible();
  await fits(page, info, "shared");

  await open(page, "/bills/new");
  const bill = page.getByRole("form", { name: "New bill" });
  // Of somebody new, so that it is not like the one of an earlier run.
  await bill.getByRole("combobox", { name: "Supplier" }).selectOption({ label: "Someone new" });
  await bill.getByLabel("Name of the new supplier").fill(`Landlord ${run}`);
  await bill.getByLabel("Item, line 1").fill("Rent");
  await bill.getByLabel("Price, line 1").fill("100");
  await bill.getByLabel("Counts as, line 1").selectOption({ label: "Rent" });
  await withoutTax(page);
  await bill.getByLabel("Project").first().selectOption({ label: rent });
  await bill.getByRole("button", { name: /^Save the bill/ }).click();
  await h1(page, /^Bill/);

  await open(page, address);
  await expect(page.getByRole("row", { name: /^Office/ })).toContainText("33.33");
  await expect(page.getByRole("row", { name: /^Office/ })).toContainText("466.67");
});

test("the donor gets a report with the same figures, as PDF and Excel", async ({ page }, info) => {
  await signInAs(page, "owner");
  await open(page, address);
  await page.getByRole("link", { name: "Report for the donor" }).click();
  await h1(page, "Report for the donor");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("273.73");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("1,226.27");
  await expect(page.getByText("626.27")).toBeVisible();
  await fits(page, info, "donor-report");
  for (const [name, end] of [
    ["PDF", ".pdf"],
    ["Excel", ".xlsx"],
  ] as const) {
    const wait = page.waitForEvent("download");
    await page.getByRole("link", { name }).click();
    expect((await wait).suggestedFilename()).toContain(end);
  }
  await page.getByRole("link", { name: "Costs with their receipts" }).click();
  await expect(page.getByRole("row", { name: /33\.33/ })).toBeVisible();
  await fits(page, info, "donor-costs");
  await page.getByRole("link", { name: "Receipts to print" }).click();
  await expect(page.getByText("No cost of these days has a photo of its receipt.")).toBeVisible();

  await open(page, "/reports/grants");
  await h1(page, "Grants");
  await fits(page, info, "report-grants");
});

test("the Owner says what happens to the rest, and the grant is finished", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, address);
  await expect(
    page.getByText("Something is still open. The Owner decides about it."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Give money back" })).toHaveCount(0);

  await signInAs(page, "owner");
  await open(page, address);
  await page.getByRole("button", { name: "Finish grant" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^We may keep the US\$626\.27/ }).check();
  await dialog.getByLabel(/^Why/).fill("Letter of the donor");
  await dialog.getByRole("button", { name: "Finish grant" }).click();
  // The rent still gives it a share.
  await expect(dialog.getByText(`The shared cost "${rent}" still gives`)).toBeVisible();
  await open(page, "/projects/shared");
  await turnTo(page, rent);
  await page.getByRole("link", { name: rent }).click();
  await confirm(page, "Stop using it", "Stop using it");
  await expect(page.getByRole("button", { name: "Use it again" })).toBeVisible();

  await open(page, address);
  await page.getByRole("button", { name: "Finish grant" }).click();
  await dialog.getByRole("checkbox", { name: /^We may keep/ }).check();
  await dialog.getByLabel(/^Why/).fill("Letter of the donor");
  await dialog.getByRole("button", { name: "Finish grant" }).click();
  await expect(page.getByText(/^Finished on .*Letter of the donor$/)).toBeVisible();
  // Its project is not in the forms any more.
  await open(page, "/transactions/new?type=expense");
  await expect(page.getByRole("option", { name: wells })).toHaveCount(0);
  await open(page, address);
  await page.getByRole("button", { name: "Open again" }).click();
  await expect(page.getByRole("button", { name: "Finish grant" })).toBeVisible();
});

test("staff do not see grants", async ({ page }) => {
  await signInAs(page, "staff");
  await expect(page.getByRole("link", { name: "Grants" })).toHaveCount(0);
  await open(page, address);
  await expect(page.getByRole("heading", { name: wells })).toHaveCount(0);
});
