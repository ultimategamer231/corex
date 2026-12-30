// Reading the books without internet (docs/finance-plan.md, F12): every report, the journal, names,
// invoices and the search are on the device and say the same as the server (FIN-39).
import { expect, type Page, test } from "@playwright/test";
import {
  chooseWord,
  fits,
  go,
  heading,
  mark,
  other,
  ownerDevice,
  PASSWORD,
} from "./device-helpers";
import { back, cutAt, open } from "./helpers";

const main = (page: Page) => page.getByRole("main");
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
const DAYS = `period=own&from=${day(300)}&to=${day(0)}`;
/** Every report but payroll, with days of its own so that both sides are asked the same. */
const REPORTS: [path: string, title: string][] = [
  [`/reports/profit?${DAYS}&basis=billed&compare=before`, "Profit and loss"],
  [`/reports/profit?${DAYS}&basis=paid`, "Profit and loss"],
  [`/reports/balance?day=${day(0)}&compare=year`, "Balance sheet"],
  [`/reports/cash?${DAYS}`, "Cash flow"],
  [`/reports/months?${DAYS}&basis=paid`, "Month by month"],
  [`/reports/owed?day=${day(0)}`, "Who owes us"],
  [`/reports/owed?day=${day(20)}&by=document`, "Who owes us"],
  [`/reports/owing?day=${day(0)}`, "Whom we owe"],
  [`/reports/customers?${DAYS}&basis=billed`, "Sales by customer"],
  [`/reports/products?${DAYS}&basis=paid`, "Sales by product"],
  [`/reports/tax?${DAYS}`, "Tax summary"],
  [`/reports/trial?day=${day(0)}`, "Trial balance"],
  [`/reports/ledger?${DAYS}`, "General ledger"],
];
/** The figures of a page: every table, line by line. */
const figures = async (page: Page) => {
  await expect(main(page).getByRole("table").first()).toBeVisible();
  return (await main(page).getByRole("row").allInnerTexts()).map((r) => r.replace(/\s+/g, " "));
};
const turnTo = async (page: Page, path: string) => {
  await page.evaluate((path) => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await expect(main(page).locator('[aria-busy="false"]').first()).toBeVisible();
};

test("every report without internet is the one of the server", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  await ownerDevice(page, `Reader ${mark()}`);
  await chooseWord(page, "Password", PASSWORD);
  const server = await other(browser, "accountant");

  // Other tests write in the same books meanwhile, so both sides are read until they agree.
  for (const [path, title] of REPORTS)
    await expect(async () => {
      await server.goto(path);
      const there = await figures(server);
      if (new URL(page.url()).pathname === "/device") await cutAt(page, "/reports", "Reports");
      await turnTo(page, path);
      await heading(page, title);
      const here = await figures(page);
      if (JSON.stringify(here) !== JSON.stringify(there)) {
        // The device hears what is new, and is cut again.
        await back(page);
        await open(page, "/device");
        await expect(page.getByText(/^Last online/)).toBeVisible();
        await page.waitForTimeout(1_000);
      }
      expect(here).toEqual(there);
      expect(here.length).toBeGreaterThan(1);
    }).toPass({ timeout: 60_000 });
  await server.context().close();

  // From a report to its entries and to one of them, by the links.
  await go(page, `/reports/profit?${DAYS}&basis=billed`, "Profit and loss");
  await fits(page, testInfo, "finance-device-report");
  await main(page)
    .getByRole("link", { name: /show what makes it$/ })
    .first()
    .click();
  await expect(main(page).getByRole("region", { name: "What makes this number" })).toBeVisible();
  await fits(page, testInfo, "finance-device-behind");
  await main(page)
    .getByRole("link", { name: /^Entry/ })
    .first()
    .click();
  await heading(page, /^Entry \d+/);
  await expect(main(page).getByRole("row").last()).toContainText("Total");

  // A choice and another page keep the place on the screen.
  await go(page, `/reports/ledger?${DAYS}`, "General ledger");
  await page.evaluate(() => window.scrollTo(0, 200));
  const account = page.getByLabel("Account", { exact: true });
  const sales = await account.getByRole("option", { name: /Sales/ }).first().getAttribute("value");
  await account.selectOption(sales);
  await expect.poll(() => new URL(page.url()).searchParams.get("account")).toBeTruthy();
  await go(page, "/reports/payroll", "This page needs the internet");
});

test("half the books on the device add up to nothing, and say so", async ({ page }) => {
  // The line breaks after the first piece of a big business.
  let all = false;
  await page.route("**/api/books", async (route) => {
    const response = await route.fetch();
    const books = (await response.json()) as { last: number };
    await route.fulfill({ response, json: all ? books : { ...books, last: books.last * 4 } });
  });
  await ownerDevice(page, `Half ${mark()}`);
  await expect(
    page.getByText("The books are coming: 25% is here. Keep the app open."),
  ).toBeVisible();
  await chooseWord(page, "Password", PASSWORD);
  await cutAt(page, "/reports/profit", "Profit and loss");
  await expect(main(page).getByText(/^Only 25% of the books is on this device/)).toBeVisible();
  await expect(main(page).getByRole("table")).toHaveCount(0);
  all = true;
  await back(page);
  await open(page, "/device");
  await expect(page.getByText("All the books are here.")).toBeVisible();
  await cutAt(page, "/reports/profit", "Profit and loss");
  await expect(main(page).getByRole("table").first()).toBeVisible();
});

test("names, invoices, the journal and the search are there without internet", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(15_000);
  await ownerDevice(page, `Seeker ${mark()}`);
  await chooseWord(page, "Password", PASSWORD);
  await open(page, "/counterparties?name=Sinkor");
  const online = await figures(page);
  await main(page).getByRole("link", { name: "Sinkor Bakery" }).click();
  await heading(page, "Sinkor Bakery");
  const address = new URL(page.url()).pathname;
  const days = `?from=${day(300)}&to=${day(1)}&side=customer`;
  await open(page, address + days);
  const statement = await figures(page);
  await open(page, "/device");
  await expect(page.getByText(/^Last online/)).toBeVisible();
  await page.waitForTimeout(1_000);

  await cutAt(page, "/", "No internet");
  await expect(main(page).getByText("Money you have now")).toBeVisible();
  await fits(page, testInfo, "finance-device-start");
  await go(page, "/counterparties", "Customers and suppliers");
  await main(page).getByRole("searchbox", { name: "Name" }).fill("Sinkor");
  await expect(main(page).getByRole("row")).toHaveCount(online.length);
  expect(await figures(page)).toEqual(online);
  await fits(page, testInfo, "finance-device-names");
  await go(page, address + days, "Sinkor Bakery");
  await expect(main(page).getByRole("table")).toBeVisible();
  expect(await figures(page)).toEqual(statement);
  await fits(page, testInfo, "finance-device-statement");

  await go(page, "/invoices", "Invoices");
  await page.getByLabel("Show", { exact: true }).selectOption("overdue");
  await expect.poll(() => new URL(page.url()).search).toBe("?status=overdue");
  await fits(page, testInfo, "finance-device-invoices");
  await main(page).getByRole("table").getByRole("link").first().click();
  await heading(page, /^Invoice /);
  await expect(main(page).getByRole("region", { name: "What happened" })).toBeVisible();
  await fits(page, testInfo, "finance-device-invoice-page");
  await go(page, "/bills", "Bills");
  await expect(main(page).getByRole("table")).toBeVisible();

  // The journal of a month, ten entries at a time.
  await go(page, "/journal", "Journal");
  await fits(page, testInfo, "finance-device-journal");
  await page.getByLabel("Month").fill(day(60).slice(0, 7));
  await expect.poll(() => new URL(page.url()).search).toContain("month=");

  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search" }).fill("sinkor");
  const results = page.getByRole("listbox", { name: "Search results" });
  await expect(results.getByRole("option").first()).toContainText("Sinkor Bakery");
  await expect(results.getByRole("group", { name: /^Invoices/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await heading(page, "Sinkor Bakery");
  await back(page);
});
