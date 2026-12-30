// The new look (docs/finance-plan.md, block F3): lists in pages of ten (FIN-94), buttons that
// say when they work (FIN-95), the two views, and the menu that can be folded.
import { expect, test } from "@playwright/test";
import { open, signInAs } from "./helpers";

const rows = "table:visible tbody tr";

test("no list shows more than ten rows, and turning a page keeps the place", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/chart");
  const list = page.locator(rows);
  await expect(list).toHaveCount(10);
  const first = await list.first().innerText();
  const pages = page.getByRole("navigation", { name: "Pages of Chart of accounts" });
  await expect(pages).toContainText(/1 to 10 of \d+/);

  // A slow connection: the old rows stay until the new ones are there.
  await page.route("**/chart?*page=2*", async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  await pages.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  const next = pages.getByRole("link", { name: "Next" });
  await next.click();
  await expect(list).toHaveCount(10);
  // Pressed again while it loads: still one page further, never two.
  await next.click();
  await expect(pages).toContainText(/11 to 20 of \d+/);
  await expect(page).toHaveURL(/page=2$/);
  await expect(list.first()).not.toHaveText(first);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(80);

  // The last page has the rest, and nothing comes after it.
  const last = pages.getByRole("list").getByRole("link").last();
  await last.click();
  await expect(last).toHaveAttribute("aria-current", "page");
  await expect(pages.getByRole("link", { name: "Next" })).toHaveCount(0);
  expect(await list.count()).toBeLessThanOrEqual(10);

  // An address of a page that is not there shows the first one.
  await open(page, "/chart?type=equity&page=40");
  await expect(list.first()).toBeVisible();

  // A choice above the list counts at once.
  await page.getByLabel("Kind", { exact: true }).selectOption({ label: "What it earns" });
  await expect(page).toHaveURL(/type=income/);
  await expect(page.locator(rows).filter({ hasText: "What the business owns" })).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/type=equity/);
  await expect(page.getByLabel("Kind", { exact: true })).toHaveValue("equity");

  for (const path of ["/journal", "/transactions", "/reports?report=statement", "/settings"]) {
    await open(page, path);
    for (const table of await page.locator("table:visible tbody").all())
      expect(await table.locator("> tr").count(), path).toBeLessThanOrEqual(10);
  }
});

test("a person chooses whose view they see, and it stays", async ({ page }) => {
  await signInAs(page, "owner");
  const menu = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await expect(menu.getByRole("link", { name: "Journal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Accountant", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The books" })).toBeVisible();
  await expect(page.getByText("Equal", { exact: true })).toBeVisible();
  await menu.getByRole("link", { name: "Journal" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  await page.reload();
  await expect(menu.getByRole("link", { name: "Chart of accounts" })).toBeVisible();

  await page.getByRole("button", { name: "Fold the menu" }).click();
  await expect(page.getByRole("button", { name: "Unfold the menu" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Unfold the menu" })).toBeVisible();
  // Folded, every page still has its name.
  await expect(menu.getByRole("link", { name: "Journal" })).toBeVisible();
});

test("an entry of the journal has equal sides and leads to its document", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/journal");
  // Other tests add entries at the same time, so it can be on a later page.
  const rent = page.locator(rows).filter({ hasText: "Warehouse rent" }).getByRole("link");
  while ((await rent.count()) === 0) {
    const shown = page.url();
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page).not.toHaveURL(shown);
    await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true");
  }
  await rent.click();
  await expect(page.getByRole("heading", { level: 1, name: /^Entry \d+$/ })).toBeVisible();
  const total = page.getByRole("row", { name: /^Total/ });
  await expect(total.getByText("1,500.00")).toHaveCount(2);
  await page.getByRole("link", { name: "Open the document" }).click();
  await expect(page).toHaveURL(/\/transactions\//);
});

test("Staff cannot open the books", async ({ page }) => {
  await signInAs(page, "staff");
  for (const path of ["/journal", "/chart", "/accounts"])
    expect((await page.request.get(path)).status(), path).toBe(404);
  await expect(
    page.getByRole("navigation", { name: "Main" }).filter({ visible: true }),
  ).not.toContainText("Journal");
  await expect(page.getByText("Money you have now")).toHaveCount(0);
});

test("a button says that it works and cannot be pressed twice", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/counterparties/new");
  let sent = 0;
  await page.route("**/counterparties/new", async (route) => {
    if (route.request().method() === "POST") {
      sent += 1;
      await new Promise((done) => setTimeout(done, 800));
    }
    await route.continue();
  });
  const form = page.getByRole("form", { name: "Add a customer or supplier" });
  const name = `Sinkor Traders ${Date.now()}`;
  await form.getByLabel(/^Name/).fill(name);
  await form.getByLabel(/^What they are|^Kind/).selectOption("customer");
  await form.getByRole("button", { name: "Add a customer or supplier" }).dblclick();
  const button = form.getByRole("button", { name: "Saving" });
  await expect(button).toBeVisible();
  await expect(button).toBeDisabled();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 10_000 });
  expect(sent).toBe(1);
});
