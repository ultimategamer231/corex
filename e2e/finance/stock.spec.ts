// Goods that are counted: the first count of a new item, an order, a delivery taken in by staff who see no
// cost, its bill, a sale and what came back, a count, and the report (FIN-54, FIN-105 to FIN-108).
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { chooseWord, go, mark, ownerDevice, PASSWORD } from "./device-helpers";
import { back, confirm, cutAt, open, signInAs, withoutTax } from "./helpers";

test.describe.configure({ mode: "serial" });

let run = "";
let goods = "";
let supplier = "";
let address = "";
let order = "";

const fits = async (page: Page, info: TestInfo, name: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, info, `finance-stock-${name}-${width}`);
  }
  await setWidth(page, 1440);
};
const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
const fact = (page: Page, label: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd");

test("the Owner lets the staff keep the stock", async ({ page }) => {
  run = Date.now().toString(36).toUpperCase();
  goods = `Lantern ${run}`;
  supplier = `Harbour ${run}`;
  await signInAs(page, "owner");
  await open(page, "/settings/selling");
  // On a second run they may already.
  const allow = page.getByRole("button", { name: "Allow Fatu Kamara: Stock" });
  if (await allow.isVisible()) await allow.click();
  await expect(page.getByRole("button", { name: "Stop Fatu Kamara: Stock" })).toBeVisible();
  await open(page, "/counterparties/new");
  const party = page.getByRole("form", { name: "Add a customer or supplier" });
  await party.getByLabel("Name").first().fill(supplier);
  await party.getByRole("combobox").first().selectOption({ label: "Supplier" });
  await party.getByRole("button", { name: "Add a customer or supplier" }).click();
  await expect(page).not.toHaveURL(/\/new/);
});

test("an item is counted from the day it has a number (FIN-108)", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/invoices/items/new");
  await page.getByLabel(/^Name/).fill(goods);
  await page.getByLabel(/^Price/).fill("20");
  await page.getByLabel("Count how many there are").check();
  await page.getByLabel("Unit").fill("pieces");
  await page.getByLabel("Low at").fill("5");
  await fits(page, info, "item-form");
  await page.getByRole("button", { name: /^Save/ }).click();
  await h1(page, goods);
  address = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "Write down what is there" }).click();
  await h1(page, "Goods that are there already");
  const form = page.getByRole("form");
  await expect(form.getByLabel("Item, line 1").locator("option:checked")).toHaveText(goods);
  await form.getByLabel("How many, line 1").fill("10");
  await form.getByLabel("Cost together, line 1").fill("50");
  await form.getByRole("radio", { name: "Nowhere yet" }).check();
  await fits(page, info, "start");
  await form.getByRole("button", { name: "Save", exact: true }).dblclick();
  await expect(page.getByText("It is written down.")).toBeVisible();
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("10 pieces");
  await expect(fact(page, "Average cost")).toHaveText("US$5.00");
  await expect(fact(page, "Worth")).toHaveText("US$50.00");
  await fits(page, info, "item");
});

test("an order gets its number once and is a document (FIN-105)", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/stock/orders/new");
  const form = page.getByRole("form", { name: "New order" });
  await form.getByRole("combobox", { name: "Supplier" }).selectOption({ label: supplier });
  await form.getByLabel("Item, line 1").fill(goods);
  // The list of the browser fills in the item; its category is not a question any more.
  await expect(form.getByText("Goods in stock", { exact: true })).toBeVisible();
  await form.getByLabel("Quantity, line 1").fill("20");
  await form.getByLabel("Price, line 1").fill("8");
  await withoutTax(page);
  await fits(page, info, "order-form");
  await form.getByRole("button", { name: "Give it a number" }).dblclick();
  await h1(page, /^Order PO-\d+$/);
  order = new URL(page.url()).pathname;
  await expect(page.getByText("US$160.00").first()).toBeVisible();
  await fits(page, info, "order");
  const pdf = await page.request.get(`${order}/pdf`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await open(page, "/stock/orders");
  await expect(page.getByRole("row", { name: new RegExp(supplier) })).toHaveCount(1);
  await fits(page, info, "orders");
});

test("staff take in what came and see no cost (FIN-105)", async ({ page, context }, info) => {
  await signInAs(page, "staff");
  await open(page, "/stock/deliveries");
  const waits = page.getByRole("listitem").filter({ hasText: supplier });
  await expect(waits).toContainText("1 item still to come");
  await fits(page, info, "deliveries-staff");
  await waits.getByRole("link").click();
  await h1(page, "Goods came");
  const form = page.getByRole("form", { name: "Goods came" });
  await expect(form.getByLabel(`Came now, ${goods}`)).toHaveValue("20");
  await form.getByLabel(`Came now, ${goods}`).fill("12");
  await fits(page, info, "delivery-form");
  await context.setOffline(true);
  await form.getByRole("button", { name: "Save delivery" }).click();
  await expect(form.getByText(/^There is no internet, so this is not saved yet/)).toBeVisible();
  await context.setOffline(false);
  await form.getByRole("button", { name: "Save delivery" }).dblclick();
  await expect(page.getByText("The delivery is written down.")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("$");

  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("22 pieces");
  await expect(page.getByText("Average cost")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("US$146.00");
  // Orders and their file show prices, so both stay with the office.
  await page.goto("/stock/orders");
  await h1(page, "Deliveries");
  expect((await page.request.get(`${order}/pdf`)).status()).toBe(404);
  await page.goto(order);
  await expect(page.getByText("US$160.00")).toHaveCount(0);
});

test("the bill of a delivery is filled in, and counts the goods once (FIN-105)", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, order);
  await expect(page.getByText("12 of 20 pieces")).toBeVisible();
  await page.getByRole("region", { name: "What came" }).getByRole("link").click();
  await expect(page.getByText("No bill yet")).toBeVisible();
  await page.getByRole("link", { name: "Write down the bill" }).click();
  const form = page.getByRole("form", { name: "New bill" });
  await expect(form.getByLabel("Quantity, line 1")).toHaveValue("12");
  await expect(form.getByLabel("Quantity, line 1")).toHaveAttribute("readonly", "");
  // Dearer than ordered.
  await form.getByLabel("Price, line 1").fill("9");
  await withoutTax(page);
  await fits(page, info, "bill");
  await form.getByRole("button", { name: "Save the bill" }).click();
  await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}/);
  await expect(page.getByText("US$108.00").first()).toBeVisible();
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("22 pieces");
  await expect(fact(page, "Worth")).toHaveText("US$158.00");
  await open(page, order);
  await confirm(page, "End order", "End order", "The rest is sold out");
  await expect(page.getByText(/^Ended: The rest is sold out/)).toBeVisible();
});

test("a sale takes goods and their cost, more than there are too, and brings them back (FIN-54)", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, "/invoices/new");
  const form = page.getByRole("form", { name: "New invoice" });
  await form.getByLabel("Customer").first().selectOption({ label: "Kollie Supermarket" });
  await form.getByLabel("Item, line 1").fill(goods);
  await expect(form.getByText("22 pieces in stock")).toBeVisible();
  await form.getByLabel("Quantity, line 1").fill("30");
  await expect(form.getByText(/^Only 22 pieces in stock\./)).toBeVisible();
  await form.getByLabel("Quantity, line 1").fill("11");
  await expect(form.getByText(/^Only 22 pieces in stock\./)).toHaveCount(0);
  await withoutTax(page);
  await form.getByRole("button", { name: /^Finish/ }).click();
  await expect(page.getByRole("dialog")).toContainText("private link");
  await page.keyboard.press("Escape");
  await h1(page, /^Invoice INV-/);
  const invoice = new URL(page.url()).pathname;
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("11 pieces");
  await expect(fact(page, "Worth")).toHaveText("US$79.00");

  await open(page, `${invoice}/credit`);
  const credit = page.getByRole("form", { name: "Make a credit note" });
  await expect(credit.getByLabel("The goods are back on the shelf")).toBeChecked();
  await credit.getByLabel(/^Why/).fill("Sent back");
  await fits(page, info, "credit");
  await credit.getByRole("button", { name: "Make the credit note" }).click();
  await h1(page, /^Credit note/);
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("22 pieces");
  await expect(fact(page, "Worth")).toHaveText("US$158.00");
});

test("a count books what is missing, and the report agrees (FIN-107)", async ({ page }, info) => {
  await signInAs(page, "staff");
  await open(page, "/stock/counts/new");
  const search = page.getByLabel("Name or code");
  if (await search.isVisible()) await search.fill(goods);
  await page.getByLabel(`Counted, ${goods}`).fill("20");
  await expect(page.getByText("2 less")).toBeVisible();
  await fits(page, info, "count-form");
  await page.getByRole("button", { name: "Save count" }).dblclick();
  await expect(page.getByText("The count is saved.")).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(goods) })).toContainText("-2");
  await expect(page.getByRole("main")).not.toContainText("$");
  const count = page.url();

  await page.context().clearCookies();
  await signInAs(page, "accountant");
  await open(page, count);
  await expect(page.getByRole("row", { name: new RegExp(goods) })).toContainText("-14.36");
  await fits(page, info, "count");
  await open(page, `/stock?name=${encodeURIComponent(goods)}`);
  const row = page.getByRole("row", { name: new RegExp(goods) });
  await expect(row).toContainText("20 pieces");
  await expect(row).toContainText("US$143.64");
  await expect(page.getByText(/^This list says/)).toHaveCount(0);
  await fits(page, info, "list");
  await open(page, "/reports/stock");
  await expect(page.getByRole("heading", { level: 1, name: "Goods in stock" })).toBeVisible();
  const excel = page.getByRole("link", { name: "Download Excel" });
  const file = await page.request.get((await excel.getAttribute("href")) ?? "");
  expect(file.headers()["content-type"]).toContain("spreadsheetml");
  await fits(page, info, "report");
});

test("what broke is written down with its cost, and taken back (FIN-108)", async ({
  page,
}, info) => {
  await signInAs(page, "accountant");
  await open(page, `${address.replace("/items/", "/changes/new?item=")}`);
  const form = page.getByRole("form");
  await expect(form.getByLabel("Item, line 1").locator("option:checked")).toHaveText(goods);
  await form.getByLabel("How many, line 1").fill("1");
  await form.getByLabel("Note").fill("Fell from the shelf");
  await fits(page, info, "change-form");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await h1(page, "Broken, lost or too old");
  await expect(page.getByRole("row", { name: new RegExp(goods) })).toContainText("7.18");
  await fits(page, info, "change");
  await confirm(page, "Take back", "Take back", "It works again");
  await expect(page.getByText(/^Taken back: It works again/)).toBeVisible();
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("20 pieces");
  await expect(fact(page, "Worth")).toHaveText("US$143.64");
});

test("a count without internet waits on the device and arrives once (FIN-38, FIN-107)", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await ownerDevice(page, `Store phone ${mark()}`);
  await chooseWord(page, "Password", PASSWORD);
  await cutAt(page, "/", "No internet");
  await go(page, "/stock/counts/new", "Count stock");
  const search = page.getByLabel("Name or code");
  if (await search.isVisible()) await search.fill(goods);
  await page.getByLabel(`Counted, ${goods}`).fill("many");
  await page.getByRole("button", { name: "Save count" }).click();
  await expect(page.getByText(`Enter a number for ${goods}, or leave it empty`)).toBeVisible();
  await page.getByLabel(`Counted, ${goods}`).fill("19");
  await fits(page, info, "count-device");
  await page.getByRole("button", { name: "Save count" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await go(page, "/stock", "Stock");
  await expect(
    page.getByRole("region", { name: "Waiting to be sent" }).getByRole("listitem"),
  ).toContainText("Stock count");
  await go(page, "/stock/orders", "This page needs the internet");
  await back(page);
  await expect(page.locator('[data-state="online"]')).toBeVisible({ timeout: 30_000 });
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });
  await open(page, address);
  await expect(fact(page, "In stock")).toHaveText("19 pieces");
  await expect(page.getByRole("row", { name: /Counted 19/ })).toHaveCount(1);
});
