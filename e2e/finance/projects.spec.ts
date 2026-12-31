// Projects, branches and hours: a project shows what it earned and cost, all parts together are the whole
// business (FIN-53), staff write only their own hours (FIN-104), hours are billed once (FIN-57), and a
// document can get another project later (FIN-102).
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
let shop = "";
let roof = "";
let customer = "";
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
const cell = (page: Page, name: string, at: number) =>
  page
    .getByRole("row", { name: new RegExp(name) })
    .getByRole("cell")
    .nth(at);

test("the Owner adds a branch with a department, and nothing twice", async ({ page }, info) => {
  run = Date.now().toString(36).toUpperCase();
  shop = `Shop ${run}`;
  roof = `Roof ${run}`;
  customer = `Lodge ${run}`;
  await signInAs(page, "owner");
  await open(page, "/settings/branches");
  const dialog = page.getByRole("dialog");
  const add = async (name: string, kind: string, parent?: string) => {
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByLabel("What it is").selectOption({ label: kind });
    if (parent) await dialog.getByLabel("Part of").selectOption({ label: parent });
    await dialog.locator('button[type="submit"]').click();
  };
  await add(shop, "Branch");
  await expect(dialog).toBeHidden();
  await add(`Repairs ${run}`, "Department", shop);
  await expect(dialog).toBeHidden();
  await add(shop, "Branch");
  await expect(dialog.getByText("There is one with this name already.")).toBeVisible();
  await page.keyboard.press("Escape");
  await open(page, "/settings/branches");
  await fits(page, info, "branches");

  await open(page, "/counterparties/new");
  const party = page.getByRole("form", { name: "Add a customer or supplier" });
  await party.getByLabel("Name").first().fill(customer);
  await party.getByRole("combobox").first().selectOption({ label: "Customer" });
  await party.getByRole("button", { name: "Add a customer or supplier" }).click();
  await expect(page).not.toHaveURL(/\/new/);
});

test("a project gathers its income and costs, and brings its branch along", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, "/projects/new");
  const form = page.getByRole("form", { name: "New project" });
  await form.getByLabel("Name").fill(roof);
  await form.getByLabel("Customer").selectOption({ label: customer });
  await form.getByLabel("Branch or department").selectOption({ label: `Repairs ${run}` });
  await form.getByLabel(/^Expected income/).fill("900");
  await form.getByLabel(/^Expected cost/).fill("400");
  await form.getByLabel("Price of one hour").fill("20");
  await form.getByRole("button", { name: "Save project" }).click();
  await h1(page, roof);
  address = new URL(page.url()).pathname;

  await open(page, "/transactions/new?type=expense");
  const spent = page.getByRole("form", { name: "Write down money out" });
  await spent.getByRole("textbox", { name: "Amount", exact: true }).fill("125.50");
  await spent.getByLabel("Paid from").selectOption({ label: "Cash box (USD)" });
  await spent.getByLabel("What it was for").selectOption({ label: "Transport and travel" });
  await spent.getByLabel("Project").selectOption({ label: roof });
  await expect(spent.getByLabel("Branch or department").locator("option:checked")).toHaveText(
    `Repairs ${run}`,
  );
  await spent.getByLabel("Note").fill(`Truck ${run}`);
  await spent.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText(/^Saved/).first()).toBeVisible();

  await open(page, "/invoices/new");
  const sold = page.getByRole("form", { name: "New invoice" });
  await sold.getByLabel("Customer").first().selectOption({ label: customer });
  await sold.getByLabel("Item, line 1").fill("First half");
  await sold.getByLabel("Quantity, line 1").fill("1");
  await sold.getByLabel("Price, line 1").fill("450");
  await withoutTax(page);
  await sold.getByLabel("Project").first().selectOption({ label: roof });
  await sold.getByRole("button", { name: /^Finish/ }).click();
  await expect(page.getByRole("dialog")).toContainText("private link");
  await page.keyboard.press("Escape");
  await h1(page, /^Invoice INV-/);
  const label = page.getByRole("region", { name: "Project and branch" });
  await expect(label).toContainText(roof);
  await expect(label).toContainText(`Repairs ${run}`);

  await open(page, address);
  await expect(page.getByText("US$450.00", { exact: true })).toBeVisible();
  await expect(page.getByText("US$125.50", { exact: true })).toBeVisible();
  await expect(page.getByText("US$324.50", { exact: true })).toBeVisible();
  await fits(page, info, "project");
});

test("staff write down their own hours, once, also when the internet goes away (FIN-104)", async ({
  page,
  context,
}, info) => {
  await signInAs(page, "staff");
  await open(page, "/hours/new");
  // Their own: nobody else can be chosen.
  await expect(page.getByLabel("Who worked")).toHaveCount(0);
  await fits(page, info, "hours-new");
  const form = page.getByRole("form", { name: "Write down hours" });
  await form.getByLabel("Hours").fill("1:30");
  await form.getByLabel("Project").selectOption({ label: roof });
  await form.getByLabel("The customer pays for these hours").check();
  await form.getByLabel("What was done").fill(`Nails ${run}`);
  await context.setOffline(true);
  await form.getByRole("button", { name: "Save hours" }).click();
  await expect(form.getByText(/^There is no internet, so this is not saved yet/)).toBeVisible();
  await context.setOffline(false);
  await form.getByRole("button", { name: "Save hours" }).dblclick();
  await expect(page.getByText(/^The hours are saved\./).first()).toBeVisible();
  await open(page, "/hours");
  await expect(page.getByRole("row", { name: new RegExp(`Nails ${run}`) })).toHaveCount(1);
  await expect(page.getByRole("row", { name: new RegExp(`Nails ${run}`) })).toContainText(
    "Waiting",
  );
  // What a project earns is not for them.
  await page.goto(address);
  await expect(page.getByText("US$450.00")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: roof })).toHaveCount(0);
});

test("the office approves the hours and invoices them once (FIN-57)", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/hours?show=waiting");
  const row = page.getByRole("row", { name: new RegExp(`Nails ${run}`) });
  await expect(row).toHaveCount(1);
  await fits(page, info, "hours-waiting");
  await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^Approve/ }).click();
  await expect(row).toHaveCount(0);

  await open(page, address);
  await page.getByRole("link", { name: "Invoice the hours" }).click();
  await h1(page, "Invoice the hours");
  const form = page.getByRole("form", { name: "Invoice the hours" });
  await expect(form.getByText("1 h 30 min chosen")).toBeVisible();
  if (await form.getByLabel("Tax", { exact: true }).isVisible())
    await form.getByLabel("Tax", { exact: true }).selectOption({ label: "No tax" });
  await fits(page, info, "hours-invoice");
  await form.getByRole("button", { name: "Make the draft" }).dblclick();
  await expect(page.getByRole("region", { name: "Hours on this invoice" })).toContainText(
    "1 h 30 min",
  );
  await expect(page.getByText("US$30.00").first()).toBeVisible();
  const draft = page.url();
  // They cannot go on a second one.
  await open(page, address);
  await expect(page.getByRole("link", { name: "Invoice the hours" })).toHaveCount(0);
  await open(page, draft);
  await confirm(page, "Take the hours off", "Take the hours off");
  await expect(page.getByRole("region", { name: "Hours on this invoice" })).toHaveCount(0);
  await open(page, address);
  await expect(page.getByRole("link", { name: "Invoice the hours" })).toBeVisible();
});

test("all parts together are the whole business, also after a change (FIN-53, FIN-102)", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, "/reports/projects");
  await turnTo(page, roof);
  await expect(cell(page, roof, 3)).toHaveText("324.50");
  const [income, costs, profit] = await page
    .getByRole("row", { name: /^The whole business/ })
    .getByRole("cell")
    .allTextContents()
    .then((all) => all.slice(1));
  const minor = (text = "") => Math.round(Number(text.replace(/[^\d.-]/g, "")) * 100);
  expect(minor(income) - minor(costs)).toBe(minor(profit));
  await fits(page, info, "report-projects");
  // Its own profit and loss, down to the entry.
  await page.getByRole("link", { name: roof, exact: true }).click();
  await expect(page.getByRole("row", { name: /^Transport and travel/ })).toContainText("125.50");
  await page
    .getByRole("row", { name: /^Transport and travel/ })
    .getByRole("link")
    .click();
  await h1(page, `${roof}: Transport and travel`);
  await page.getByRole("link", { name: `Truck ${run}` }).click();

  // The truck was not for this project after all.
  await page.getByRole("button", { name: "Change project or branch" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Project" }).selectOption({ label: "No project" });
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  const label = page.getByRole("region", { name: "Project and branch" });
  await expect(label).toContainText(`Before: ${roof}, Repairs ${run}`);
  await fits(page, info, "place-changed");
  await open(page, "/reports/projects");
  await turnTo(page, roof);
  await expect(cell(page, roof, 3)).toHaveText("450.00");
  await open(page, "/reports/branches");
  await turnTo(page, `of which Repairs ${run}`);
  await expect(cell(page, `of which Repairs ${run}`, 3)).toHaveText("324.50");

  await open(page, address);
  await confirm(page, "Finish project", "Finish project");
  await expect(page.getByText("Finished", { exact: true }).first()).toBeVisible();
  await open(page, "/transactions/new?type=expense");
  await expect(page.locator("option", { hasText: roof })).toHaveCount(0);
});
