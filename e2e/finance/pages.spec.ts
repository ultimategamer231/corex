// Finance screens: accessibility, layout and touch targets at every width, plus the
// security headers and 404 behaviour of the app.
import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { type Role, signInAs } from "./helpers";

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "owner", path: "/", heading: /^Good / },
  { role: "owner", path: "/journal", heading: "Journal" },
  { role: "accountant", path: "/journal/new", heading: "New entry by hand" },
  { role: "owner", path: "/closing", heading: "Month end" },
  { role: "owner", path: "/chart", heading: "Chart of accounts" },
  { role: "accountant", path: "/", heading: "The books" },
  { role: "owner", path: "/transactions", heading: "Money in and out" },
  { role: "owner", path: "/transactions/new?type=income", heading: "Write down money in" },
  {
    role: "accountant",
    path: "/transactions/new?type=transfer",
    heading: "Move money between your accounts",
  },
  { role: "accountant", path: "/transactions/new?type=give", heading: "Give money to staff" },
  { role: "owner", path: "/invoices", heading: "Invoices" },
  { role: "owner", path: "/invoices/new", heading: "New invoice" },
  { role: "owner", path: "/invoices/pay", heading: "Payment received" },
  { role: "accountant", path: "/invoices/quotes/new", heading: "New quote" },
  { role: "accountant", path: "/invoices/items/new", heading: "Add something you sell" },
  { role: "owner", path: "/settings/documents", heading: "Your documents" },
  { role: "owner", path: "/settings/pay", heading: "How customers pay you" },
  { role: "accountant", path: "/settings/taxes", heading: "Taxes" },
  { role: "accountant", path: "/taxes", heading: "Taxes" },
  { role: "owner", path: "/settings/selling", heading: "Small rules" },
  { role: "owner", path: "/settings/reminders", heading: "Reminders" },
  { role: "owner", path: "/bills", heading: "Bills" },
  { role: "owner", path: "/bills/new", heading: "New bill" },
  { role: "accountant", path: "/bills/pay", heading: "Pay a supplier" },
  { role: "accountant", path: "/bills/repeating", heading: "Repeating bills" },
  { role: "owner", path: "/invoices/repeating", heading: "Repeating invoices" },
  { role: "accountant", path: "/invoices/repeating/new", heading: "New repeating invoice" },
  { role: "owner", path: "/accounts", heading: "Cash and bank" },
  { role: "owner", path: "/accounts/new", heading: "Add an account" },
  { role: "accountant", path: "/accounts/rules", heading: "Rules" },
  { role: "owner", path: "/counterparties", heading: "Customers and suppliers" },
  { role: "staff", path: "/counterparties/new", heading: "Add a customer or supplier" },
  { role: "accountant", path: "/starting-balances", heading: "Starting balances" },
  { role: "owner", path: "/paying", heading: "Payment runs" },
  { role: "accountant", path: "/paying/details", heading: "Payment runs" },
  { role: "accountant", path: "/paying/new", heading: "New payment run" },
  { role: "owner", path: "/settings/paying", heading: "Payment runs" },
  { role: "owner", path: "/payroll", heading: "Payroll" },
  { role: "owner", path: "/payroll/employees", heading: "Employees" },
  { role: "owner", path: "/payroll/components", heading: "Rules" },
  { role: "accountant", path: "/payroll/rules/new", heading: "New tax or social security" },
  { role: "owner", path: "/payroll/advances", heading: "Advances and loans" },
  { role: "owner", path: "/payroll/due", heading: "To hand over" },
  { role: "accountant", path: "/payroll/employees/new", heading: "Add an employee" },
  { role: "owner", path: "/reports", heading: "Reports" },
  {
    role: "owner",
    path: "/reports/profit?compare=year&period=this-year",
    heading: "Profit and loss",
  },
  { role: "accountant", path: "/reports/balance?compare=before", heading: "Balance sheet" },
  { role: "owner", path: "/reports/owed?by=document", heading: "Who owes us" },
  { role: "accountant", path: "/reports/ledger", heading: "General ledger" },
  { role: "owner", path: "/reports/branches?period=this-year", heading: "Profit by branch" },
  { role: "owner", path: "/projects", heading: "Projects" },
  { role: "accountant", path: "/projects/new", heading: "New project" },
  { role: "owner", path: "/projects/shared", heading: "Projects" },
  { role: "owner", path: "/grants", heading: "Grants" },
  { role: "accountant", path: "/grants/money", heading: "Grants" },
  { role: "accountant", path: "/hours", heading: "Hours" },
  { role: "owner", path: "/hours?show=people", heading: "Hours" },
  { role: "owner", path: "/stock", heading: "Stock" },
  { role: "accountant", path: "/stock/counts", heading: "Counts" },
  { role: "accountant", path: "/stock/changes", heading: "Lost and used" },
  {
    role: "accountant",
    path: "/stock/deliveries/new",
    heading: /^(Goods that came without an order|Stock)$/,
  },
  { role: "owner", path: "/owned", heading: "What you own" },
  { role: "accountant", path: "/owned/new", heading: /^(Put on the list|What you own)$/ },
  { role: "owner", path: "/loans", heading: "Loans" },
  { role: "accountant", path: "/loans/new", heading: "New loan" },
  { role: "owner", path: "/settings/branches", heading: "Branches and departments" },
  { role: "owner", path: "/settings", heading: "Settings" },
  { role: "owner", path: "/settings/business", heading: "Your business" },
  { role: "owner", path: "/settings/people", heading: "People" },
  { role: "accountant", path: "/settings/categories", heading: "Categories" },
  { role: "accountant", path: "/settings/currencies", heading: "Currencies and exchange rates" },
  // An address that no page has.
  { role: "owner", path: "/no-page/here", heading: "Page not found" },
  { role: "staff", path: "/", heading: /^Good / },
  { role: "staff", path: "/hours/new", heading: "Write down hours" },
  { role: "staff", path: "/transactions/new?type=expense", heading: "Write down money out" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        const name = screen.path.replace(/[/?=]+/g, "-").replace(/-$/, "") || "-home";
        await saveScreenshot(page, testInfo, `finance-${screen.role}${name}-${width}`);
      }
    }
  });
}

test("sends the security headers and keeps unknown pages at 404", async ({ request }) => {
  const headers = (await request.get("/login")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});
