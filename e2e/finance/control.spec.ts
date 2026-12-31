// Keeping control: a large expense that needs a second person, tax kept back from a supplier until the tax
// office has it, a budget, a cost spread over months and the forecast (FIN-58, FIN-52, FIN-99 to FIN-101).
// Everything has a name of its own on every try, so a second one starts clean.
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
let works = "";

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
/** Opens the small form behind a button, fills it and sends it. */
async function inDialog(page: Page, button: string | RegExp, fill: Record<string, string>) {
  await page.getByRole("button", { name: button }).first().click();
  const dialog = page.getByRole("dialog");
  for (const [label, value] of Object.entries(fill)) await dialog.getByLabel(label).fill(value);
  await dialog.locator('button[type="submit"]').click();
  return dialog;
}
async function spend(page: Page, amount: string, category: string, note: string) {
  await open(page, "/transactions/new?type=expense");
  const form = page.getByRole("form", { name: "Write down money out" });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill(amount);
  await form.getByLabel("Paid from").selectOption({ label: `${bank} (USD)` });
  await form.getByLabel("What it was for").selectOption({ label: category });
  await form.getByLabel("Note").fill(note);
  await form.getByRole("button", { name: /^Save/ }).click();
}
const balance = async (page: Page, amount: string) => {
  await open(page, "/accounts");
  await expect(page.getByRole("link", { name: new RegExp(bank) }).first()).toBeVisible();
  await page
    .getByRole("link", { name: new RegExp(bank) })
    .first()
    .click();
  await h1(page, bank);
  await expect(page.getByText(amount).first()).toBeVisible();
};

test("the Owner says from which amount somebody else has to agree", async ({ page }, info) => {
  run = Date.now().toString(36).toUpperCase();
  bank = `Control ${run}`;
  works = `Works ${run}`;
  await signInAs(page, "owner");
  await open(page, "/accounts/new");
  const account = page.getByRole("form", { name: "Add an account" });
  await account.getByRole("textbox", { name: "Name" }).fill(bank);
  await account.getByLabel("Kind").selectOption({ label: "Bank" });
  await account.getByLabel("How much is in it").fill("50000");
  await account.getByRole("button", { name: /^(Save|Add)/ }).click();
  await h1(page, "Cash and bank");
  await open(page, "/settings/categories");
  await page.getByRole("button", { name: "Add a category" }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel(/^Name/).fill(works);
  await add.getByLabel(/^Kind/).selectOption("cost");
  await add.getByRole("button", { name: "Add a category" }).click();
  await expect(add).toBeHidden();
  await open(page, "/settings/approvals");
  const dialog = await inDialog(page, /^(Set a|Change the) limit$/, {
    "Highest amount one person may spend alone": "9000",
  });
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Above US$9,000.00")).toBeVisible();
  await fits(page, info, "approvals");
});

test("a large expense is asked for, and nothing is booked", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await spend(page, "9500", works, `Generator ${run}`);
  await h1(page, "Large expense");
  await expect(page.getByText("You entered this. Somebody else has to agree.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Agree" })).toHaveCount(0);
  await balance(page, "US$50,000.00");
  // Two halves on the same day are one expense for the limit.
  await spend(page, "4600", works, `Half one ${run}`);
  await expect(page).toHaveURL(/done=saved/);
  await spend(page, "4600", works, `Half two ${run}`);
  await h1(page, "Large expense");
  await page.waitForLoadState("networkidle");
  await confirm(page, "Take it back", "Take it back");
  await expect(page.getByText("Taken back", { exact: true }).first()).toBeVisible();
  await open(page, "/transactions/waiting");
  await fits(page, info, "expenses-waiting");
});

test("the Owner agrees to one and declines another", async ({ page, browser }, info) => {
  const other = await browser.newContext();
  const staff = await other.newPage();
  await signInAs(staff, "staff");
  await spend(staff, "9800", works, `Truck ${run}`);
  await h1(staff, "Large expense");
  const asked = staff.url();

  await signInAs(page, "owner");
  await open(page, "/transactions");
  await page.getByRole("link", { name: "See it" }).click();
  await h1(page, "Large expenses");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("row", { name: new RegExp(`Generator ${run}`) })
    .getByRole("link")
    .click();
  await h1(page, "Large expense");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("US$9,500.00").first()).toBeVisible();
  await fits(page, info, "expense-waiting");
  await page.getByRole("button", { name: "Agree" }).dblclick();
  await expect(page.getByText("Agreed", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open the entry" }).click();
  await expect(page.getByText(`Generator ${run}`).first()).toBeVisible();

  await open(page, asked);
  await confirm(page, "Decline", "Decline", "Not this year");
  await expect(page.getByText("Declined", { exact: true }).first()).toBeVisible();
  await staff.reload();
  await expect(staff.getByText("Not this year")).toBeVisible();
  await other.close();
  // 50,000 less the generator and the half that was below the limit.
  await balance(page, "US$35,900.00");
});

test("a transfer that costs more than the limit waits for a second person", async ({
  page,
}, info) => {
  const savings = `Savings ${run}`;
  await signInAs(page, "owner");
  await open(page, "/accounts/new");
  const account = page.getByRole("form", { name: "Add an account" });
  await account.getByRole("textbox", { name: "Name" }).fill(savings);
  await account.getByLabel("Kind").selectOption({ label: "Bank" });
  await account.getByRole("button", { name: /^(Save|Add)/ }).click();
  await h1(page, "Cash and bank");

  await signInAs(page, "accountant");
  await open(page, "/transactions/new?type=transfer");
  const form = page.getByRole("form", { name: "Move money between your accounts" });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill("100");
  await form.getByLabel(/^From/).selectOption({ label: `${bank} (USD)` });
  await form.getByLabel(/^To/).selectOption({ label: `${savings} (USD)` });
  await form.getByLabel(/^Fee/).fill("9500");
  await form.getByRole("button", { name: /^Save/ }).click();
  await h1(page, "Large expense");
  await expect(page.getByText("Moved between accounts")).toBeVisible();
  await expect(page.getByText("US$9,500.00")).toBeVisible();
  await expect(page.getByText(savings)).toBeVisible();
  await fits(page, info, "transfer-waiting");
  const asked = page.url();
  await signInAs(page, "owner");
  await open(page, asked);
  await confirm(page, "Decline", "Decline", "No bank takes that much");
  await expect(page.getByText("Declined", { exact: true }).first()).toBeVisible();
  await balance(page, "US$35,900.00");
});

test("tax is kept back from a supplier and handed over", async ({ page }, info) => {
  // From the setting to the paper of the supplier, with four sizes on four pages.
  test.slow();
  const tax = `Service tax ${run}`;
  const supplier = `Duala Repairs ${run}`;
  await signInAs(page, "accountant");
  await open(page, "/settings/kept-tax");
  const add = await inDialog(page, "Add a tax", { Name: tax, Percent: "150" });
  await expect(add.getByText("Enter a percent between 0 and 100").first()).toBeVisible();
  await add.getByLabel("Percent").fill("10");
  await add.getByLabel("Day of the next month").fill("15");
  await add.locator('button[type="submit"]').click();
  await expect(add).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(tax) })).toContainText("10%");
  await fits(page, info, "kept-tax-settings");

  await open(page, "/bills/new");
  const form = page.getByRole("form", { name: "New bill" });
  await form.getByRole("combobox", { name: "Supplier" }).selectOption({ label: "Someone new" });
  await form.getByLabel("Name of the new supplier").fill(supplier);
  await form.getByLabel("Number on the bill").fill(`R-${run}`);
  await page.getByLabel("Item, line 1").fill("Repair of the cold room");
  await page.getByLabel("Price, line 1").fill("200");
  await page.getByLabel("Counts as, line 1").selectOption({ label: works });
  await withoutTax(page);
  await form.getByRole("button", { name: "Save the bill" }).click();
  await h1(page, `Bill R-${run}`);
  const bill = new URL(page.url()).pathname;

  // The usual tax of this supplier is chosen by itself when they are paid.
  await page.getByRole("link", { name: supplier, exact: true }).first().click();
  await h1(page, supplier);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Change ?: Usual tax/ }).click();
  const usual = page.getByRole("dialog");
  await usual.getByRole("combobox", { name: "Tax" }).selectOption({ label: `${tax}, 10%` });
  await usual.locator('button[type="submit"]').click();
  await expect(usual).toBeHidden();
  await open(page, bill);
  await page.locator(`a[href^="/bills/pay?"]`).first().click();
  await h1(page, "Pay a supplier");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Tax to keep back")).toHaveValue(/.+/);
  await page.getByLabel("Amount before the tax").fill("200");
  await page.getByLabel("Paid from").selectOption({ label: `${bank} (USD)` });
  const answer = page.getByRole("status").filter({ hasText: `${tax} stays back` });
  await expect(answer).toContainText("US$20.00");
  await expect(answer).toContainText("US$180.00");
  await fits(page, info, "pay-with-kept-tax");
  await page.getByRole("button", { name: "Save the payment" }).dblclick();
  await expect(page.getByRole("heading", { level: 1, name: /^(Bill|Payment) / })).toBeVisible();
  await open(page, bill);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await balance(page, "US$35,720.00");

  await open(page, "/taxes/kept");
  await fits(page, info, "kept-taxes");
  await page.getByRole("link", { name: new RegExp(`^${tax}, `) }).click();
  await h1(page, new RegExp(`^${tax}, `));
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("row", { name: new RegExp(supplier) })).toContainText("20.00");
  await expect(page.getByText(/^1 supplier has no tax number/)).toBeVisible();
  await fits(page, info, "kept-tax");
  const excel = await page.request.get(
    (await page.getByRole("link", { name: /^Excel/ }).getAttribute("href")) ?? "",
  );
  expect(excel.headers()["content-type"]).toContain("spreadsheetml");
  await page.getByRole("button", { name: "Hand it over" }).click();
  const pay = page.getByRole("dialog");
  await pay.getByLabel("Paid from").selectOption({ label: `${bank} (USD)` });
  await pay.getByLabel("Number of the receipt").fill(`TAX-${run}`);
  await pay.locator('button[type="submit"]').dblclick();
  await expect(pay).toBeHidden();
  await expect(page.getByText("Handed over", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Hand it over" })).toHaveCount(0);
  await balance(page, "US$35,700.00");

  // The paper the supplier needs for their own tax.
  await open(page, bill);
  await page.locator('a[href*="/bills/payments/"]').first().click();
  await h1(page, /^Payment /);
  const pdf = await page.request.get(
    (await page.getByRole("link", { name: "PDF for the supplier" }).getAttribute("href")) ?? "",
  );
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
});

test("a cost for a year counts a part in each month", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await spend(page, "1200", "Insurance", `Insurance ${run}`);
  await expect(page).toHaveURL(/done=saved/);
  await page.getByRole("link", { name: "Spread over months" }).click();
  await h1(page, "Spread this cost");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("About US$100.00 each month.")).toBeVisible();
  await fits(page, info, "cost-new");
  await page.getByLabel("How many months").fill("1");
  await page.getByRole("button", { name: "Spread it" }).click();
  await expect(page.getByText("Enter a number between 2 and 120").first()).toBeVisible();
  await page.getByLabel("How many months").fill("12");
  await page.getByRole("button", { name: "Spread it" }).click();
  await h1(page, new RegExp(`Insurance ${run}`));
  await expect(page.getByText("US$1,100.00")).toBeVisible();
  await expect(page.getByText("Counted", { exact: true })).toHaveCount(1);
  await fits(page, info, "cost");
  await open(page, "/costs");
  await expect(page.getByRole("row", { name: new RegExp(`Insurance ${run}`) })).toContainText(
    "1 of 12",
  );
  await fits(page, info, "costs");
});

test("a budget stands beside what really happened", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/budgets");
  await page.getByRole("button", { name: "Plan a category" }).click();
  const which = page.getByRole("dialog");
  await which.getByLabel("Which category?").selectOption({ label: "Insurance" });
  await which.locator('button[type="submit"]').click();
  await h1(page, "Budget for Insurance");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Whole year").fill("60");
  await page.getByRole("button", { name: "Fill the months" }).click();
  await fits(page, info, "budget-category");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("The budget is saved.")).toBeVisible();
  await open(page, "/budgets?show=year");
  const row = page.getByRole("row", { name: /^Insurance/ });
  await expect(row).toContainText("60.00");
  await expect(row).toContainText("too much");
  await fits(page, info, "budgets");
  const excel = await page.request.get(
    (await page.getByRole("link", { name: "Excel" }).getAttribute("href")) ?? "",
  );
  expect(excel.headers()["content-type"]).toContain("spreadsheetml");
});

test("the forecast knows what the Owner expects, and says when the money runs low", async ({
  page,
}, info) => {
  await signInAs(page, "owner");
  await open(page, "/forecast");
  await expect(page.getByText(/^Your money (lasts|stays)/)).toBeVisible();
  const day = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  const own = page.getByRole("region", { name: "Expected by you" });
  await own.getByRole("button", { name: "Add", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What it is").fill(`New shop ${run}`);
  await dialog.getByLabel("Amount in USD").fill("900000");
  await dialog.getByLabel("Expected on").fill(day);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^Your money runs low on /)).toBeVisible();
  await fits(page, info, "forecast");
  await page.getByRole("link", { name: "90 days" }).click();
  await expect(page).toHaveURL(/days=90/);
  await page.waitForLoadState("networkidle");
  const item = own.getByRole("listitem").filter({ hasText: `New shop ${run}` });
  await item.getByRole("button", { name: /^Remove/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(item).toHaveCount(0);
  await expect(page.getByText(/^Your money (lasts|stays)/)).toBeVisible();
});

test("a part the Owner hides leaves the menu for everybody, and comes back", async ({
  page,
  browser,
}) => {
  await signInAs(page, "owner");
  const other = await browser.newContext();
  const accountant = await other.newPage();
  await signInAs(accountant, "accountant");
  await open(page, "/settings/package");
  // On a second try it can still be hidden.
  const press = async (button: "Hide" | "Use again") => {
    await page.getByRole("button", { name: new RegExp(`^${button} ?: Forecast$`) }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  if (await page.getByText("Hidden", { exact: true }).isVisible()) await press("Use again");
  const inUse = page.getByText("In use", { exact: true });
  const all = await inUse.count();
  await press("Hide");
  await expect(page.getByText("Hidden", { exact: true })).toBeVisible();
  await expect(inUse).toHaveCount(all - 1);
  expect((await accountant.goto("/forecast"))?.status()).toBe(404);
  await expect(accountant.getByRole("link", { name: "Forecast", exact: true })).toHaveCount(0);
  await press("Use again");
  await expect(inUse).toHaveCount(all);
  expect((await accountant.goto("/forecast"))?.status()).toBe(200);
  await other.close();
});

test("staff do not see plans, costs over time or the forecast", async ({ page }) => {
  await signInAs(page, "staff");
  for (const path of ["/budgets", "/costs", "/forecast", "/taxes/kept", "/settings/kept-tax"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
  expect((await page.request.get("/budgets/export")).status()).toBe(404);
});
