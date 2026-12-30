// A new client's first day: until the owner has answered six questions there are no books
// (docs/finance-plan.md, block F3). One test, because the books start only once.
import { readdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { signInAs } from "../finance/helpers";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { SCHEMA } from "./helpers";

const title = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 15_000 });

/** The address of every page that needs no record. */
const PAGES = readdirSync("apps/finance/app/(app)", { recursive: true, encoding: "utf8" })
  .filter((file) => /(^|\/)page\.tsx$/.test(file) && !file.includes("["))
  .map((file) => `/${file.replace(/\/?page\.tsx$/, "")}`);

test("the owner starts the books, and nobody gets in before", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();

  const staff = await visitor();
  await signInAs(staff, "staff", { schema: SCHEMA, first: "The books are not started yet" });
  await staff.goto("/transactions/new?type=income");
  await expect(staff).toHaveURL(/\/start$/);
  await expect(staff.getByRole("form")).toHaveCount(0);

  const owner = await visitor();
  await signInAs(owner, "owner", { schema: SCHEMA, first: "Start your books" });
  // No page shows an error instead: each one leads to the first questions.
  expect(PAGES.length).toBeGreaterThan(40);
  for (const path of [...PAGES, "/reports/profit", "/reports/balance"]) {
    await owner.goto(path);
    await expect(owner, path).toHaveURL(/\/start$/);
  }
  for (const width of widths) {
    await setWidth(owner, width);
    await expectNoSeriousA11yViolations(owner);
    await expectNoHorizontalOverflow(owner);
    await expectTouchTargets(owner);
    if (width === 390 || width === 1440)
      await saveScreenshot(owner, testInfo, `finance-start-${width}`);
  }
  const begin = owner.getByRole("button", { name: "Start the books" });
  await begin.click();
  await expect(owner.getByText("Choose the kind of business")).toBeVisible();

  await owner
    .getByLabel("What kind of business is it?")
    .selectOption({ label: "Restaurant or food" });
  await owner.getByLabel("Country").selectOption({ label: "Kenya" });
  // Nobody checked the rules of this country, and the page says so (FIN-92).
  const unchecked = owner.getByText(/^Corex has not checked the rules of this country/);
  await expect(unchecked).toBeVisible();
  await owner.getByLabel("Country").selectOption({ label: "Liberia" });
  await expect(unchecked).toBeHidden();
  await owner.getByLabel("Country").selectOption({ label: "Kenya" });
  await owner.getByLabel("Time zone").selectOption("Africa/Nairobi");
  await owner.getByLabel("Main currency").selectOption("KES");
  await owner.getByLabel("First month of your business year").selectOption({ label: "July" });
  await begin.click();
  await title(owner, /^Good /);
  await expect(owner.getByText("Money you have now")).toBeVisible();
  await expect(owner.getByText("Nothing waits for you.")).toBeVisible();

  // The questions are answered: the page is gone, and everybody can start.
  await owner.goto("/start");
  await title(owner, /^Good /);
  await staff.goto("/");
  await title(staff, /^Good /);

  // No tax is offered for a country nobody looked up.
  await owner.goto("/settings/taxes");
  await expect(unchecked).toBeVisible();
  await expect(owner.getByRole("button", { name: "Use these taxes" })).toHaveCount(0);

  // Starting balances from two files (FIN-13): the difference is seen, then nothing is left open.
  const first = `${new Date().getUTCFullYear() - 1}-01-15`;
  await owner.goto("/starting-balances");
  await owner.waitForLoadState("networkidle");
  const form = owner.getByRole("form", { name: "Starting balances" });
  const csv = (name: string, text: string) => ({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(text, "utf8"),
  });
  await form
    .getByLabel("Bring in a file: Balances")
    .setInputFiles(
      csv(
        "trial.csv",
        'Trial balance\nCode,Account,Debit,Credit\n,Old van,"250,000",\nTotal,,1,1\n',
      ),
    );
  await expect(form.getByText("1 row was read. Check it below.")).toBeVisible();
  await expect(form.getByText("Choose the account")).toBeVisible();
  const vans = form.getByLabel("Account, row 1");
  await vans.selectOption(
    (await vans
      .locator("option", { hasText: /Vehicles|Equipment/ })
      .first()
      .getAttribute("value")) ?? "",
  );
  await expect(form.getByText("Choose the account")).toHaveCount(0);
  await form
    .getByLabel("Bring in a file: Invoices that were not paid yet")
    .setInputFiles(
      csv(
        "open.csv",
        `Customer,Number,Date,Open amount\nMama Njeri Hotel,OLD-7,${first},"12,500.50"\n`,
      ),
    );
  await expect(form.getByText("Together KSh")).toBeVisible();
  await form
    .getByLabel("Bring in a file: Bills you had not paid yet")
    .setInputFiles(
      csv(
        "bills.csv",
        `Supplier,Bill no,Bill date,Amount\nRift Valley Tea,RV-3,${first},"2,500"\n`,
      ),
    );
  await expect(form.getByText("Together KSh")).toHaveCount(2);
  await expect(form.getByText(/^The sides differ by/)).toContainText("260,000.50");
  for (const width of widths) {
    await setWidth(owner, width);
    await expectNoSeriousA11yViolations(owner);
    await expectNoHorizontalOverflow(owner);
    await expectTouchTargets(owner);
    if (width === 390 || width === 1440)
      await saveScreenshot(owner, testInfo, `finance-start-balances-${width}`);
  }
  await form.getByRole("button", { name: /^Put the difference in/ }).click();
  await expect(form.getByText("Both sides are equal.")).toBeVisible();
  await form.getByRole("button", { name: "Book the starting balances" }).click();
  await expect(owner.getByText("The starting balances are in the books.")).toBeVisible();
  await owner.goto("/counterparties");
  await expect(owner.getByRole("row", { name: /Mama Njeri Hotel/ })).toContainText("12,500.50");
  await expect(owner.getByRole("row", { name: /Rift Valley Tea/ })).toContainText("2,500.00");
  await owner.goto("/bills");
  await owner.getByRole("link", { name: "RV-3" }).click();
  await expect(owner.getByText("It was open on the first day of these books.")).toBeVisible();
});
