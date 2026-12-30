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
import { confirm, open } from "../finance/helpers";

const demo = { demo: "finance", home: /^(Good |The books)/, quote: "finance" } as const;
const logInAs = demoLogin(demo);

demoTests(demo);

test("sample entries cannot be cancelled, the visitor's own can", async ({ page }) => {
  await logInAs(page, "Accountant");
  await open(page, "/transactions?type=expense");
  // The payment of a bill is cancelled on its own page.
  await page
    .getByRole("row", { name: /Transport and travel|Office supplies|Cost of goods sold/ })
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
  await expect(
    page.getByText("Organization settings, users and roles cannot be changed in the demo."),
  ).toBeVisible();
  await expect(page.getByRole("form", { name: "Organization settings" })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Add a user" })).toHaveCount(0);

  await open(page, "/reports?report=statement");
  const form = page.getByRole("form", { name: "Choose a report" });
  await form.getByLabel("Account (for statements)").selectOption({ label: "Cash box" });
  await form.getByLabel("From").fill("2020-01-01");
  await expect(
    page.getByText("Files in the demo hold at most 200 rows. Choose a shorter period."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download Excel" })).toHaveCount(0);
});

const screens: { role: string; path: string; heading: string | RegExp }[] = [
  { role: "Owner", path: "/", heading: /^Good / },
  { role: "Owner", path: "/invoices", heading: "Invoices" },
  { role: "Owner", path: "/payroll", heading: "Payroll" },
  { role: "Accountant", path: "/reports", heading: "Reports" },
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
          `finance-demo-${screen.role.toLowerCase()}${screen.path.replaceAll("/", "-") || "-home"}-${width}`,
        );
      }
    }
  });
}
