// The Finance demo (SPEC.md 11.2, 11.3): banner, role logins, sample entries
// protected, settings read-only, export limit, and its screens at every width.
import { expect, test } from "@playwright/test";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { back, confirm, cutAt, open } from "../finance/helpers";

const demo = { demo: "finance", home: /^(Good |The books)/, quote: "finance" } as const;
const logInAs = demoLogin(demo);

demoTests(demo);

test("sample entries cannot be cancelled, the visitor's own can", async ({ page }) => {
  await logInAs(page, "Accountant");
  await open(page, "/transactions?type=expense");
  // The payment of a bill is cancelled on its own page.
  await page
    .getByRole("row", { name: /Transport and travel|Office supplies|Cost of goods sold/ })
    // On a second try the visitor's own one is there, cancelled.
    .filter({ hasNotText: "Cancelled" })
    .first()
    .getByRole("link")
    .first()
    .click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Cancel entry", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Reason/).fill("Trying it out");
  await dialog.getByRole("button", { name: "Cancel entry", exact: true }).click();
  await expect(dialog.getByText(/cannot change sample records/)).toBeVisible();
  await page.keyboard.press("Escape");

  await open(page, "/transactions/new?type=expense");
  const form = page.getByRole("form");
  await form.getByRole("textbox", { name: "Amount" }).fill("15");
  await form
    .getByRole("combobox", { name: "Paid from", exact: true })
    .selectOption({ label: "Cash box (USD)" });
  await form
    .getByRole("combobox", { name: "What it was for", exact: true })
    .selectOption({ label: "Transport and travel" });
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await confirm(page, "Cancel entry", "Cancel entry", "Visitor test");
  await expect(page.getByText("Visitor test")).toBeVisible();
});

test("a new entry does not push a row to the next page while pages are turned", async ({
  page,
}) => {
  await logInAs(page, "Accountant");
  await open(page, "/transactions");
  const links = () =>
    page
      .locator("table:visible tbody a")
      .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  const first = await links();
  expect(first).toHaveLength(10);

  const other = await page.context().newPage();
  await open(other, "/transactions/new?type=income");
  const form = other.getByRole("form");
  await form.getByRole("textbox", { name: "Amount" }).fill("7");
  await form
    .getByRole("combobox", { name: "Paid into", exact: true })
    .selectOption({ label: "Cash box (USD)" });
  await form
    .getByRole("combobox", { name: "What it was for", exact: true })
    .selectOption({ label: "Sales" });
  await form.getByRole("button", { name: /^Save|^Record/ }).click();
  await expect(other).toHaveURL(/\/transactions(\/[\w-]+)?(\?.*)?$/);
  await other.waitForLoadState("networkidle");

  const pages = page.getByRole("navigation", { name: "Pages of Money in and out" });
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(pages).toContainText("11 to 20");
  const second = await links();
  expect(second).toHaveLength(10);
  expect(second.filter((href) => first.includes(href))).toEqual([]);
});

test("a visitor sees whom to remind and what to pay, and no email leaves the demo", async ({
  page,
}) => {
  await logInAs(page, "Accountant");
  await page.goto("/invoices/reminders");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Remind" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Send the email" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Make the link" }).click();
  await expect(dialog.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/bills?status=soon");
  await expect(page.getByRole("link", { name: "2207" })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("organization settings and users are read-only, long exports are refused", async ({
  page,
}) => {
  await logInAs(page, "Owner");
  await open(page, "/settings");
  await expect(page.getByText("but nothing is saved")).toBeVisible();
  await open(page, "/settings/people");
  const add = page.getByRole("form", { name: "Add a person" });
  await add.getByLabel(/^Name/).fill("A Visitor");
  await add.getByLabel(/^Email/).fill("visitor@example.com");
  await add.getByLabel(/^Role/).selectOption("staff");
  await add.getByRole("button", { name: "Create the account" }).click();
  await expect(add.getByText(/demo/i)).toBeVisible();
  await expect(page.getByText("A Visitor")).toHaveCount(0);

  await open(page, "/reports/account?period=own&from=2025-01-01&to=2030-01-01");
  await page.getByLabel("Account", { exact: true }).selectOption({ label: "Cash box" });
  await expect(
    page.getByText("Files in the demo hold at most 200 rows. Choose a shorter period."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download Excel" })).toHaveCount(0);
});

test("the reports have a year of figures, and a number opens what makes it", async ({ page }) => {
  await logInAs(page, "Owner");
  await open(page, "/reports/profit?period=last-year&compare=year");
  await expect(page.getByRole("row", { name: /^Profit / }).last()).toBeVisible();
  await page
    .getByRole("row", { name: /^Rent / })
    .getByRole("link")
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Rent" })).toBeVisible();
  await expect(page.locator("table:visible tbody tr").first()).toContainText("rent");
  await open(page, "/day-totals");
  await expect(page.getByText("1 name has no account yet")).toBeVisible();
  await expect(page.getByText("Accounts to choose")).toHaveCount(1);
});

test("a statement is ready to match, with a mistake to find", async ({ page }) => {
  await logInAs(page, "Accountant");
  await open(page, "/");
  await page.getByRole("link", { name: /: \d+ lines? of Bank account \(USD\) to match/ }).click();
  await expect(page.getByText(/^Matched up to /)).toBeVisible();
  const all = page.getByRole("button", { name: /^Match all \d+ sure ones/ });
  // On a second try they are matched already.
  if (await all.isVisible()) await all.click();
  await expect(all).toHaveCount(0);
  await expect(page.getByRole("row", { name: /MONTHLY MAINT FEE/ })).toContainText("by your rule");
  await expect(page.getByRole("row", { name: /PAYNESVILLE SCHOOL/ })).toContainText("US$540.00");
  // The finished months of the sample data stay.
  await page.getByRole("link", { name: "Finished" }).click();
  await expect(page.getByRole("table").getByRole("link")).toHaveCount(2);
});

test("a month is ready to close, and an entry of last year waits for the Owner", async ({
  page,
}) => {
  await logInAs(page, "Accountant");
  await open(page, "/closing");
  const close = page.getByRole("link", { name: /^Close / });
  await expect(page.getByRole("heading", { name: / can be closed$/ })).toBeVisible();
  await close.click();
  await expect(page.getByRole("heading", { level: 1, name: /^Close / })).toBeVisible();
  // On a second try this month is closed, and the next one still has work.
  if (await page.getByRole("heading", { name: "Everything is ready" }).isVisible()) {
    await page.getByRole("checkbox", { name: /^I have looked at/ }).check();
    await page.getByRole("button", { name: /^Close / }).click();
    await expect(page.getByText(/ is closed\.$/)).toBeVisible();
  }
  await open(page, "/closing");
  await close.click();
  await expect(page.getByRole("heading", { name: "What has to be done" })).toBeVisible();

  await logInAs(page, "Owner");
  await open(page, "/closing");
  const years = page.getByRole("navigation", { name: "Business years" }).getByRole("link");
  const memo = page.getByRole("link", { name: /^Checking the books of / });
  for (let i = 0; i < (await years.count()) && !(await memo.isVisible()); i++) {
    await years.nth(i).click();
    await expect(years.nth(i)).toHaveAttribute("aria-current", "page");
  }
  await memo.click();
  await expect(page.getByRole("heading", { level: 1, name: /^Checking the books/ })).toBeVisible();
  const approve = page.getByRole("button", { name: "Approve and book" });
  if (await approve.isVisible()) await confirm(page, "Approve and book", "Approve and book");
  await expect(page.getByRole("link", { name: "Open it in the journal" })).toBeVisible();
});

test("the Owner approves the payments that wait, and the accountant marks one as paid", async ({
  page,
}) => {
  await logInAs(page, "Owner");
  await open(page, "/paying");
  await page.getByRole("link", { name: "Payment run 2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Payment run 2" })).toBeVisible();
  const approve = page.getByRole("button", { name: "Approve", exact: true });
  await page.waitForLoadState("networkidle");
  // On a second try it is approved already.
  if (await approve.isVisible()) {
    await approve.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Your password")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Approve" }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(page.getByText(/Approved by /).first()).toBeVisible();
  const at = new URL(page.url()).pathname;

  await logInAs(page, "Accountant");
  await open(page, at);
  const row = page.getByRole("row", { name: /^Bomi Transport Union/ });
  const paid = row.getByRole("button", { name: /^Paid/ });
  if (await paid.isVisible()) {
    await paid.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reference of the bank").fill("BT-1");
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog).toBeHidden();
  }
  await expect(row).toContainText("Reference BT-1");
  await open(page, "/paying/details");
  await expect(page.getByRole("row", { name: /^Ganta Building Supplies/ })).toContainText(
    "You wrote these",
  );
});

const screens: { role: string; path: string; heading: string | RegExp }[] = [
  { role: "Owner", path: "/", heading: /^Good / },
  { role: "Owner", path: "/invoices", heading: "Invoices" },
  { role: "Owner", path: "/payroll", heading: "Payroll" },
  { role: "Owner", path: "/paying", heading: "Payment runs" },
  { role: "Accountant", path: "/reports", heading: "Reports" },
  { role: "Owner", path: "/reports/profit?compare=before", heading: "Profit and loss" },
  { role: "Accountant", path: "/day-totals", heading: "Days from other systems" },
  { role: "Accountant", path: "/closing", heading: "Month end" },
  { role: "Accountant", path: "/accounts", heading: "Cash and bank" },
  { role: "Staff", path: "/transactions", heading: "Money in and out" },
];

for (const screen of screens) {
  test(`demo ${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await logInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        await saveScreenshot(
          page,
          testInfo,
          `finance-demo-${screen.role.toLowerCase()}${screen.path.replace(/[/?=]+/g, "-") || "-home"}-${width}`,
        );
      }
    }
  });
}

test("a visitor goes on without internet, and cannot change the rules for others", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await logInAs(page, "Owner");
  await open(page, "/settings/devices");
  await page.getByRole("form", { name: "Rules" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/demo/i).first()).toBeVisible();
  await expect(page.getByLabel("Remove the copy after")).toHaveValue("14");
  await open(page, "/device");
  await page.getByLabel("Name of this device").fill("Phone of a visitor");
  await page.getByRole("button", { name: "Use this device without internet" }).click();
  const form = page.getByRole("form", { name: "How it opens without internet" });
  await form.getByLabel("Password for this device").fill("only for this demo");
  await form.getByLabel("Once more").fill("only for this demo");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Opens with your password for this device")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await cutAt(page, "/transactions/new?type=expense", "Write down money out");
  const money = page.getByRole("form", { name: "Write down money out" });
  await money.getByRole("textbox", { name: "Amount", exact: true }).fill("4.20");
  await money.getByLabel("Paid from").selectOption({ label: "Cash box (USD)" });
  await money.getByLabel("What it was for").selectOption({ label: "Transport and travel" });
  await money.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await back(page);
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });
});

test("a visitor tries another package on their own screen only", async ({ page, browser }) => {
  await logInAs(page, "Owner");
  await open(page, "/settings/package");
  await page.getByRole("button", { name: "Show Basic" }).click();
  // Payroll, paying, large expenses, tax kept back, budgets, the forecast, costs over time,
  // projects, branches, hours, stock, what the business owns, loans and grants.
  await expect(page.getByText("Not in your package")).toHaveCount(14);
  // What is there stays readable, and nothing can be added.
  await open(page, "/payroll");
  await expect(page.getByText(/^Payroll is not in your package/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare payroll" })).toHaveCount(0);
  await expect(page.getByRole("row")).not.toHaveCount(0);
  expect((await page.goto("/payroll/employees/new"))?.status()).toBe(404);

  const other = await browser.newContext();
  const somebody = await other.newPage();
  await logInAs(somebody, "Owner");
  await open(somebody, "/payroll");
  await expect(somebody.getByRole("button", { name: "Prepare payroll" })).toBeVisible();
  await other.close();

  await open(page, "/settings/package");
  await page.getByRole("button", { name: "Show Business" }).click();
  await expect(page.getByText("In use", { exact: true })).toHaveCount(13);
  // A shop does not meet grants. Who looks at the package for NGOs does, with the names they use.
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Grants" })).toHaveCount(0);
  expect((await page.goto("/grants"))?.status()).toBe(404);
  await open(page, "/settings/package");
  await page.getByRole("button", { name: "Show NGO" }).click();
  await expect(page.getByText("In use", { exact: true })).toHaveCount(14);
  await menu.getByRole("link", { name: "Grants" }).click();
  await page.getByRole("link", { name: "Young electricians" }).click();
  await page.getByRole("link", { name: "Report for the donor" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Report for the donor");
  await open(page, "/reports/balance");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Statement of financial position",
  );
  await open(page, "/reports/profit");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Statement of activities");
  await expect(page.getByRole("cell", { name: "All income" })).toBeVisible();
});
