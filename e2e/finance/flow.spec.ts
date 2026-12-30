// SPEC.md 9.5: create accounts, record income and expense, transfer, invoice with a
// partial payment, payroll approved and paid, reports with the expected totals.
// (Recording an entry offline is covered with the offline work in Step 12.)
import { expect, type Page, test, type TestInfo } from "@playwright/test";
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

// A 1x1 PNG, as a receipt photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function addAccount(page: Page, name: string, opening: string) {
  await open(page, "/accounts/new");
  const form = page.getByRole("form", { name: "Add an account" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Kind").selectOption("Cash");
  await form.getByLabel("Currency").selectOption("USD");
  await form.getByLabel("How much is in it on the first day").fill(opening);
  await form.getByRole("button", { name: "Add an account" }).click();
  await expect(page).toHaveURL(/\/accounts\?done=added/);
}

async function record(
  page: Page,
  type: "income" | "expense" | "transfer",
  fields: { amount: string; account: string; to?: string; category?: string; receipt?: boolean },
) {
  await open(page, `/transactions/new?type=${type}`);
  const form = page.getByRole("form");
  const select = (name: string) => form.getByRole("combobox", { name, exact: true });
  await form.getByRole("textbox", { name: "Amount" }).fill(fields.amount);
  const from = { income: "Paid into", expense: "Paid from", transfer: "From" }[type];
  await select(from).selectOption({ label: `${fields.account} (USD)` });
  if (fields.to) await select("To").selectOption({ label: `${fields.to} (USD)` });
  if (fields.category) await select("What it was for").selectOption({ label: fields.category });
  if (fields.receipt) {
    await form
      .getByLabel("Receipt photo", { exact: true })
      .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
    await expect(form.getByRole("img", { name: "Receipt photo, page 1" })).toBeVisible();
  }
  await form.getByRole("button", { name: /^Save US\$/ }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
}

async function statementClosing(page: Page, account: string): Promise<string> {
  await open(page, "/reports/account");
  await page.getByLabel("Account", { exact: true }).selectOption({ label: account });
  await expect(page.getByRole("heading", { name: `Statement of ${account}` })).toBeVisible();
  const row = page.getByRole("row", { name: /Balance after/ });
  await expect(row).toBeVisible();
  return (await row.getByRole("cell").last().textContent()) ?? "";
}

test("the Owner creates two accounts", async ({ page }) => {
  await signInAs(page, "owner");
  await addAccount(page, "E2E Cash", "100");
  await addAccount(page, "E2E Bank", "0");
  await expect(page.getByRole("row", { name: /E2E Cash/ })).toContainText("US$100.00");
});

test("income, an expense with a receipt photo and a transfer update the balances", async ({
  page,
}) => {
  await signInAs(page, "owner");
  await record(page, "income", { amount: "500", account: "E2E Cash", category: "Sales" });
  await record(page, "expense", {
    amount: "120",
    account: "E2E Cash",
    category: "Rent",
    receipt: true,
  });
  await expect(page.getByRole("link", { name: "Open the receipt" })).toBeVisible();
  await record(page, "transfer", { amount: "200", account: "E2E Cash", to: "E2E Bank" });
  await open(page, "/accounts");
  await expect(page.getByRole("row", { name: /E2E Cash/ })).toContainText("US$280.00");
  await expect(page.getByRole("row", { name: /E2E Bank/ })).toContainText("US$200.00");
});

test("cancelling an entry books it back and restores the balance", async ({ page }) => {
  await signInAs(page, "owner");
  await record(page, "expense", {
    amount: "35",
    account: "E2E Cash",
    category: "Transport and travel",
  });
  await confirm(page, "Cancel entry", "Cancel entry", "Entered by mistake");
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.getByText("Entered by mistake")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel entry" })).toHaveCount(0);
  await open(page, "/accounts");
  await expect(page.getByRole("row", { name: /E2E Cash/ })).toContainText("US$280.00");
});

test("an invoice is issued and partly paid into an account", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, "/invoices/new");
  const create = page.getByRole("form", { name: "New invoice" });
  await create
    .getByRole("combobox", { name: "Customer" })
    .selectOption({ label: "Kollie Supermarket" });
  await create.getByLabel("Currency").selectOption("USD");
  await page.getByLabel("Item, line 1").fill("Rice, 25 kg bags");
  await page.getByLabel("Quantity, line 1").fill("2");
  await page.getByLabel("Price, line 1").fill("150");
  await withoutTax(page);
  // A second line under another category, added by mistake and taken out again.
  await create.getByRole("button", { name: "Add a line" }).click();
  await page.getByLabel("Item, line 2").fill("Delivery");
  await page.getByLabel("Price, line 2").fill("25");
  await create.getByRole("button", { name: "More about line 2" }).click();
  await page.getByLabel("Counts as, line 2").selectOption({ label: "Delivery fees" });
  await expect(create.locator("dl")).toContainText("US$325.00");
  await create.getByRole("button", { name: "Remove line 2" }).click();
  await expect(create.locator("dl")).toContainText("US$300.00");
  await create.getByRole("button", { name: "Finish and send" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1, name: /Invoice INV-\d+/ })).toBeVisible();
  const invoice = page.url();

  await page.getByRole("link", { name: "Payment received" }).click();
  await page.waitForLoadState("networkidle");
  const pay = page.getByRole("form", { name: "Payment received" });
  await pay.getByRole("textbox", { name: "How much came in" }).fill("100");
  await pay.getByLabel("How it was paid").selectOption({ label: "Mobile money" });
  await pay.getByLabel("Paid into").selectOption({ label: "E2E Bank (USD)" });
  await pay.getByRole("button", { name: "Save the payment" }).click();
  await expect(page.getByText("The payment is written down.")).toBeVisible();
  await open(page, invoice);
  await expect(page.getByText("Part paid", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Money" })).toContainText("US$200.00");
  await expect(page.getByRole("link", { name: /^RCT-/ })).toHaveCount(1);

  // A phone shows the customer and the state under the number.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/invoices");
  const row = page.getByRole("row", { name: /Kollie Supermarket/ }).first();
  await expect(row).toContainText("Part paid");
});

test("payroll is prepared, approved by the Owner and marked paid", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, "/payroll");
  await page.getByRole("button", { name: "Prepare payroll" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Payroll of / })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("row", { name: /Korpo Wleh/ })).toContainText("US$486.50");
  await confirm(page, "Approve payroll", "Approve payroll");
  await expect(page.getByText("To pay", { exact: true })).toBeVisible();

  const pay = page.getByRole("form", { name: "Mark as paid" });
  await pay.getByLabel("Pay USD salaries from").selectOption({ label: "Bank account (USD)" });
  await pay.getByLabel("Pay LRD salaries from").selectOption({ label: "Mobile money (LRD)" });
  await pay.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByText(/^Paid on \d/)).toBeVisible();
  // The payroll, and what it owed to staff in each currency.
  await expect(page.getByText("Paid", { exact: true })).toHaveCount(3);
  const slip = await page.request.get(
    (await page.getByRole("link", { name: "Payslip of Korpo Wleh" }).getAttribute("href")) ?? "",
  );
  expect(slip.headers()["content-type"]).toBe("application/pdf");
});

test("reports show the expected totals and export them", async ({ page }) => {
  await signInAs(page, "owner");
  // Money left once for each currency.
  await open(page, "/transactions?type=expense");
  await expect(page.getByText(/^Payroll .* \(1 payslip\)$/)).toHaveCount(2);
  expect(await statementClosing(page, "E2E Cash")).toBe("280.00");
  expect(await statementClosing(page, "E2E Bank")).toBe("300.00");
  const excel = await page.request.get(
    (await page.getByRole("link", { name: "Download Excel" }).getAttribute("href")) ?? "",
  );
  expect(excel.headers()["content-type"]).toContain("spreadsheetml");
  const pdf = await page.request.get(
    (await page.getByRole("link", { name: "Download PDF" }).getAttribute("href")) ?? "",
  );
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  await open(page, "/reports/payroll");
  await expect(page.getByRole("row", { name: /Total USD/ })).toContainText("486.50");
});

test("Staff record entries but cannot reach payroll, reports or exports (FIN-07)", async ({
  page,
}) => {
  await signInAs(page, "staff");
  const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await expect(nav.getByRole("link", { name: "Payroll" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Reports" })).toHaveCount(0);
  await record(page, "expense", {
    amount: "12.50",
    account: "Cash box",
    category: "Office supplies",
  });
  for (const path of [
    "/payroll",
    "/payroll/advances",
    "/payroll/due",
    "/payroll/rules/new",
    "/reports",
    "/reports/profit",
    "/reports/profit/export?format=xlsx",
    "/settings",
  ]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  await open(page, "/transactions");
  await expect(page.getByRole("link", { name: "Office supplies" })).toHaveCount(1);
  await expect(page.getByRole("row", { name: /Rent/ })).toHaveCount(0);
});

// Taxes of salaries, advances and what is owed (FIN-51, FIN-97, FIN-98), in the month before: the
// payroll above is final, so nothing here changes it.
const before = (() => {
  const day = new Date();
  day.setUTCDate(1);
  day.setUTCMonth(day.getUTCMonth() - 1);
  return day.toISOString().slice(0, 7);
})();

const fits = async (page: Page, info: TestInfo, name: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) await saveScreenshot(page, info, `${name}-${width}`);
  }
  await setWidth(page, 1440);
};

test("the taxes of salaries of the country count after somebody says so", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, "/payroll/components");
  const form = page.getByRole("form", { name: "Taxes on salaries in Liberia" });
  await form.getByLabel("First month").fill(before);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Tick the box when you looked at the figures").first()).toBeVisible();
  await form.getByLabel("I looked at the figures. An accountant confirms them.").check();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const rules = page.getByRole("region", { name: "Taxes and social security" });
  await expect(rules.getByRole("row", { name: /Income tax/ })).toContainText("Nothing up to");
  await expect(rules.getByRole("row", { name: /Social security/ })).toContainText(
    "4% employee, 6% employer",
  );

  // One without any percentage is refused where it stands.
  await rules.getByRole("link", { name: "Social security" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Social security" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Kept back from the employee, in percent").fill("");
  await page.getByLabel("Paid by the employer on top, in percent").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter at least one percentage")).toBeVisible();
});

test("an advance is given, and the payslip takes a part of it back", async ({ page }, info) => {
  test.setTimeout(120_000);
  await signInAs(page, "accountant");
  await open(page, "/payroll/advances");
  await page.getByRole("button", { name: "Give an advance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Employee").selectOption({ label: "Korpo Wleh" });
  await dialog.getByLabel("Amount").fill("100");
  await dialog.getByLabel("Taken from").selectOption({ label: "Bank account (USD)" });
  await dialog.getByLabel("Given on").fill(`${before}-01`);
  await dialog.getByLabel("Taken back each month").fill("150");
  await dialog.getByLabel("First month").fill(before);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByText("Enter an amount up to the whole advance").first()).toBeVisible();
  await dialog.getByLabel("Taken back each month").fill("50");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: /Korpo Wleh/ })).toContainText("US$100.00");

  await open(page, "/payroll");
  await page.getByRole("textbox", { name: "Month" }).fill(before);
  await page.getByRole("button", { name: "Prepare payroll" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Payroll of / })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const korpo = page.getByRole("region", { name: "Payslips" }).getByRole("row", {
    name: /Korpo Wleh/,
  });
  // 500.00 a month are 100,000 LRD at 200. A year of it: 6,500 + 90,000 + 100,000 of tax, a twelfth
  // is 16,375 LRD or 81.88. Social security is 20.00, the pension 13.50, the advance 50.00.
  await page.getByRole("button", { name: "Change the rate" }).click();
  const rate = page.getByRole("dialog");
  await rate.getByLabel("LRD for 1 USD").fill("200");
  await rate.locator('button[type="submit"]').click();
  await expect(rate).toBeHidden();
  await expect(page.getByText("Rate: 1 USD = 200 LRD, entered by hand")).toBeVisible();
  await expect(korpo).toContainText("US$334.62");

  // 100.00 more: 120,000 LRD, tax 21,375 LRD or 106.88, social security 24.00.
  await page.getByRole("button", { name: "Add for one month" }).click();
  const bonus = page.getByRole("dialog");
  await bonus.getByLabel("Employee").selectOption({ label: "Korpo Wleh" });
  await bonus.getByLabel("What the payslip says").fill("Bonus");
  await bonus.getByLabel("Amount").fill("100");
  await bonus.locator('button[type="submit"]').click();
  await expect(bonus).toBeHidden();
  await expect(korpo).toContainText("US$405.62");
  await fits(page, info, "payroll-draft");

  await korpo.getByRole("link", { name: "Korpo Wleh", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Korpo Wleh" })).toBeVisible();
  const lines = page.getByRole("region", { name: "How it was worked out" });
  await expect(lines.getByRole("row", { name: /Income tax/ })).toContainText(
    "L$120,000.00 is taxed with L$21,375.00",
  );
  await expect(lines.getByRole("row", { name: /Income tax/ })).toContainText("106.88");
  await expect(
    page.getByRole("region", { name: "Paid by the employer on top" }).getByRole("row", {
      name: /Employer's part/,
    }),
  ).toContainText("US$36.00");
  await fits(page, info, "payslip");
});

test("an approved payroll is taken back, approved again and paid", async ({ page }, info) => {
  test.setTimeout(120_000);
  await signInAs(page, "owner");
  await open(page, "/payroll");
  const month = new Date(`${before}-01T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  await page.getByRole("link", { name: month }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Payroll of ${month}` })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await confirm(page, "Approve payroll", "Approve payroll");
  const owed = page.getByRole("region", { name: "What this month owes" });
  await expect(owed.getByRole("row", { name: /Income tax/ }).first()).toBeVisible();
  await confirm(page, "Take it back", "Take it back", "A bonus was forgotten");
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(owed).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await confirm(page, "Approve payroll", "Approve payroll");
  await expect(page.getByText("To pay", { exact: true })).toBeVisible();

  // The cost is in the books already: only the accounts are asked for.
  const pay = page.getByRole("form", { name: "Mark as paid" });
  await expect(pay.getByLabel("Category")).toHaveCount(0);
  await pay.getByLabel("Pay USD salaries from").selectOption({ label: "Bank account (USD)" });
  await pay.getByLabel("Pay LRD salaries from").selectOption({ label: "Mobile money (LRD)" });
  await pay.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByText(/^Paid on \d/)).toBeVisible();
  // Money left, so it stays as it is.
  await expect(page.getByRole("button", { name: "Take it back" })).toHaveCount(0);
  await fits(page, info, "payroll-paid");

  await owed
    .getByRole("row", { name: /Income tax/ })
    .filter({ hasText: "US$106.88" })
    .getByRole("link")
    .click();
  await expect(page.getByRole("heading", { level: 1, name: `Income tax, ${month}` })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const list = page.getByRole("region", { name: "The list" });
  await expect(list.getByRole("row", { name: /Korpo Wleh/ })).toContainText("Missing");
  const excel = await page.request.get(
    (await page.getByRole("link", { name: "Excel" }).getAttribute("href")) ?? "",
  );
  expect(excel.headers()["content-type"]).toContain("spreadsheetml");
  await page.getByRole("button", { name: "Pay it" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount")).toHaveValue("106.88");
  await dialog.getByLabel("Taken from").selectOption({ label: "Bank account (USD)" });
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay it" })).toHaveCount(0);
  await fits(page, info, "payroll-due");
  await page.getByRole("region", { name: "Payments" }).getByRole("link").click();
  await expect(page.getByText("This paid tax or social security of salaries.")).toBeVisible();
  await page.getByRole("link", { name: "See what it paid" }).click();
  await expect(page).toHaveURL(/\/payroll\/due\//);

  await open(page, "/payroll/advances");
  await expect(page.getByRole("row", { name: /Korpo Wleh/ })).toContainText("US$50.00");
  await page.getByRole("link", { name: "Korpo Wleh" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Advance of Korpo Wleh" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: `Payslip of ${month}` })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Money brought back" }).click();
  await dialog.getByLabel("Put into").selectOption({ label: "Bank account (USD)" });
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Paid back", { exact: true }).first()).toBeVisible();
  await fits(page, info, "payroll-advance");
});

test("who works how is kept on the page of the employee", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/payroll/employees");
  await page.getByRole("link", { name: /Boima Toe/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boima Toe" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const details = page.getByRole("form", { name: "Details" });
  await details.getByLabel("Last day of work").fill("2001-01-01");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(
    details.getByText("The last day of work cannot be before the first").first(),
  ).toBeVisible();
  await details.getByLabel("Last day of work").fill("");
  await details.getByLabel("Tax number").fill("500-1");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByText(/^Saved\./).first()).toBeVisible();
  const rules = page.getByRole("form", { name: "Taxes and social security" });
  await rules.getByLabel("Social security").uncheck();
  await rules.getByRole("button", { name: "Save" }).click();
  await expect(rules.getByText("Saved for this employee.").first()).toBeVisible();
  await open(page, page.url());
  await expect(rules.getByLabel("Social security")).not.toBeChecked();
  await expect(rules.getByLabel("Income tax")).toBeChecked();
  await fits(page, info, "employee");
});
