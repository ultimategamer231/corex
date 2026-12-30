// Selling (docs/finance-plan.md, block F5): from the settings over a quote and an invoice to the
// private link of a customer, the payment, goods that come back and the money given back.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
// A second try starts with new names, so nothing of the first one is in the way.
const run = Date.now().toString(36).toUpperCase();
const CUSTOMER = `Duala Traders ${run}`;
const VAT = `VAT ${run}`;
const RICE = `Rice ${run}`;

async function fits(page: Page, shot?: [Parameters<typeof saveScreenshot>[1], string]) {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (shot && (width === 390 || width === 1440))
      await saveScreenshot(page, shot[0], `${shot[1]}-${width}`);
  }
}
const pdfOf = async (page: Page, href: string | null) => {
  const file = await page.request.get(href ?? "");
  expect(file.headers()["content-type"]).toBe("application/pdf");
  return (await file.body()).length;
};
const line = (page: Page, label: string, n = 1) => page.getByLabel(`${label}, line ${n}`);
/** The page of the newest document of this customer. */
let invoice = "";

test("the settings of selling: a tax, a look and what is sold", async ({ page }, testInfo) => {
  await signInAs(page, "owner");
  await open(page, "/settings/taxes");
  // The taxes found for the country count only after somebody said yes (FIN-25). A second
  // try finds them saved already.
  const found = page.getByRole("form", { name: "Start with the taxes of Liberia" });
  if (await found.isVisible()) {
    await fits(page, [testInfo, "finance-taxes-start"]);
    const use = found.getByRole("button", { name: "Use these taxes" });
    await use.click();
    await expect(found.getByRole("alert")).toBeVisible();
    await found.getByRole("checkbox").last().check();
    await use.click();
    const row = page.getByRole("row", { name: /GST/ });
    await expect(row).toContainText("VAT 15% since 1 Jan 2027");
    await expect(row).toContainText("Ministry of Finance");
    await row.getByRole("button", { name: "Stop using it" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Stop using it" }).click();
    await expect(row).toContainText("Not used");
  }
  await page.getByRole("button", { name: "Add a tax" }).first().click();
  const tax = page.getByRole("form", { name: "Add a tax" });
  await tax.getByLabel("Name").fill(VAT);
  await tax.getByLabel("Percent").fill("16");
  await tax.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: new RegExp(VAT) })).toContainText("16%");

  await open(page, "/settings/documents");
  const look = page.getByRole("form", { name: "Your documents" });
  await look
    .locator('input[type="file"]')
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await look.getByLabel("Look").selectOption({ label: "With a color band" });
  // The picture beside it changes at once, as soon as the page is ready.
  await expect(async () => {
    await look.getByLabel("What an invoice is called").fill("");
    await look.getByLabel("What an invoice is called").fill("Tax invoice");
    await expect(page.getByRole("article").getByText("Tax invoice")).toBeVisible({ timeout: 500 });
  }).toPass();
  await look.getByRole("button", { name: "Save" }).click();
  await expect(look.getByText("Saved.")).toBeVisible();
  await look.getByLabel("What an invoice is called").fill("Invoice");
  await look.getByRole("button", { name: "Save" }).click();
  await expect(look.getByText("Saved.")).toBeVisible();

  await open(page, "/invoices/items/new");
  const item = page.getByRole("form");
  await item.getByLabel("Name").fill(RICE);
  await item.getByLabel("Price").fill("32.00");
  await item.getByLabel("Tax").selectOption({ label: `${VAT}` });
  await item.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What you sell" })).toBeVisible();
  await open(page, `/invoices/items?name=${encodeURIComponent(RICE)}`);
  await expect(page.getByText(RICE)).toBeVisible();
});

test("payment details stand on invoices only after a second person looked (FIN-88)", async ({
  browser,
}, testInfo) => {
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();
  const [owner, office] = await Promise.all([visitor(), visitor()]);
  await Promise.all([signInAs(owner, "owner"), signInAs(office, "accountant")]);
  await open(owner, "/settings/pay");
  await owner.getByRole("button", { name: "Add a way to pay" }).first().click();
  const form = owner.getByRole("form", { name: "Add a way to pay" });
  await form.getByLabel("What it is").selectOption({ label: "Mobile money" });
  await form.getByLabel("Bank or company").fill(`Mobile ${run}`);
  await form.getByLabel("In whose name").fill("E2E Traders");
  await form.getByRole("textbox", { name: "Number", exact: true }).fill("0770 123 456");
  await form.getByRole("button", { name: "Save" }).click();
  const mine = owner.getByRole("listitem").filter({ hasText: `Mobile ${run}` });
  await expect(mine).toContainText("Waits for a second person");
  await expect(mine.getByRole("button", { name: "Confirm" })).toHaveCount(0);
  await fits(owner, [testInfo, "finance-pay-details"]);

  await open(office, "/settings/pay");
  const waits = office.getByRole("listitem").filter({ hasText: `Mobile ${run}` });
  await waits.getByRole("button", { name: "Confirm" }).click();
  await office.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(waits).toContainText("On your invoices");
  await Promise.all([office.context().close(), owner.context().close()]);
});

test("a quote becomes an invoice with the same lines", async ({ page }, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, "/invoices/quotes/new");
  const form = page.getByRole("form", { name: "New quote" });
  await form.getByRole("combobox", { name: "Customer" }).selectOption({ label: "Someone new" });
  await form.getByLabel("Name of the new customer").fill(CUSTOMER);
  // Nothing written down yet: it can be kept for later, but not be finished.
  await form.getByRole("button", { name: "Finish and send" }).click();
  await expect(form.getByText("Write down at least one item").first()).toBeVisible();
  // A known item brings its price and its tax.
  await line(page, "Item").fill(RICE);
  await expect(line(page, "Price")).toHaveValue(/^32/);
  await line(page, "Quantity").fill("10");
  await line(page, "Discount, %").fill("5");
  await form.getByRole("button", { name: "Add a line" }).click();
  await line(page, "Item", 2).fill("Delivery");
  await line(page, "Price", 2).fill("25");
  await line(page, "Tax", 2).selectOption({ label: "No tax" });
  // 10 x 32.00 less 5% is 304.00, and 16% of it is 48.64. Delivery has no tax.
  const total = form.locator("dl");
  await expect(total).toContainText("US$329.00");
  await expect(total).toContainText("US$48.64");
  await expect(total).toContainText("US$377.64");
  await fits(page, [testInfo, "finance-quote-form"]);
  await form.getByRole("button", { name: "Finish and send" }).click();
  const send = page.getByRole("dialog");
  await expect(send).toContainText("private link");
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1, name: /^Quote QUO-/ })).toBeVisible();
  await fits(page, [testInfo, "finance-quote"]);
  await page.getByRole("button", { name: "Customer said yes" }).click();
  await expect(page.getByText("Accepted", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Make an invoice of it" }).click();
  await expect(page.getByText("This is the invoice of the quote.")).toBeVisible();
  const change = page.getByRole("form", { name: "Change the invoice" });
  await expect(change.locator("dl")).toContainText("US$377.64");
  await page.waitForLoadState("networkidle");
  await change.getByRole("button", { name: "Finish and send" }).click();
  await expect(page.getByRole("dialog")).toContainText("private link");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1, name: /^Invoice INV-/ })).toBeVisible();
  invoice = new URL(page.url()).pathname;
});

test("the customer opens the private link and says it is paid (FIN-89)", async ({
  browser,
  page,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, invoice);
  expect(
    await pdfOf(page, await page.getByRole("link", { name: "Open the PDF" }).getAttribute("href")),
  ).toBeGreaterThan(5_000);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const send = page.getByRole("dialog");
  await send.getByRole("button", { name: "Make the link" }).click();
  const link = await send
    .getByRole("link", { name: "Look at it like your customer" })
    .getAttribute("href");
  await expect(send.getByLabel("Your words")).toHaveValue(new RegExp(`${CUSTOMER}[\\s\\S]*/d/`));

  const guest = await (
    await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })
  ).newPage();
  const secret = new URL(link ?? "").pathname;
  await open(guest, secret);
  await expect(guest.getByRole("article")).toContainText("US$377.64");
  await expect(guest.getByRole("article")).toContainText(`Mobile ${run}`);
  await fits(guest, [testInfo, "finance-guest"]);
  expect(await pdfOf(guest, `${secret}/pdf`)).toBeGreaterThan(5_000);
  const paid = guest.getByRole("form", { name: "Did you pay already?" });
  await paid.getByLabel("How you paid").selectOption({ label: "Mobile money" });
  await paid.getByLabel("Reference of the payment").fill(`TRX-${run}`);
  await paid.getByRole("button", { name: "I have paid" }).click();
  await expect(guest.getByText(/^Thank you\./)).toBeVisible();
  // A changed address opens nothing, and says nothing more.
  await open(guest, `${secret.slice(0, -2)}xx`);
  await expect(guest.getByText("This link does not work any more").first()).toBeVisible();

  await open(page, invoice);
  await expect(page.getByRole("region", { name: "The customer says it is paid" })).toContainText(
    `TRX-${run}`,
  );
  await expect(page.getByText(/^Your customer opened it on/)).toBeVisible();
  // It is only a message: the invoice is still open.
  await expect(page.getByText("Not paid", { exact: true }).first()).toBeVisible();
  await confirm(page, "Close the link", "Close the link");
  await expect(page.getByRole("button", { name: "Close the link" })).toHaveCount(0);
  await open(guest, secret);
  await expect(guest.getByText("This link does not work any more").first()).toBeVisible();
  await guest.context().close();
});

test("a payment is saved once, also with two fast presses and without internet", async ({
  page,
  context,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, invoice);
  await page.getByRole("link", { name: "Payment received" }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Payment received" });
  await expect(form.getByRole("textbox", { name: "How much came in" })).toHaveValue("377.64");
  await form.getByRole("textbox", { name: "How much came in" }).fill("400");
  await form.getByLabel("Paid into").selectOption({ label: "Bank account (USD)" });
  await form.getByLabel("How it was paid").selectOption({ label: "Bank" });
  await form.getByRole("button", { name: "Save the payment" }).click();
  await expect(form.getByText("Choose what happens with the rest")).toBeVisible();
  await form.getByLabel("Keep US$22.36 as credit of the customer").check();
  await fits(page, [testInfo, "finance-payment-form"]);
  await context.setOffline(true);
  await form.getByRole("button", { name: "Save the payment" }).click();
  await expect(form.getByText(/^There is no internet, so this is not saved yet/)).toBeVisible();
  await context.setOffline(false);
  await form.getByRole("button", { name: "Save the payment" }).dblclick();
  await expect(page.getByText(/written down/).first()).toBeVisible();
  await open(page, invoice);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  const receipts = page.getByRole("region", { name: "Money" }).getByRole("link", { name: /^RCT-/ });
  await expect(receipts).toHaveCount(1);
  await receipts.click();
  await expect(page.getByRole("heading", { level: 1, name: /^Receipt RCT-/ })).toBeVisible();
  await fits(page, [testInfo, "finance-receipt"]);
  await pdfOf(page, await page.getByRole("link", { name: "Open the PDF" }).getAttribute("href"));
});

test("goods come back, and the customer gets the money back (FIN-19)", async ({
  page,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, invoice);
  await page.getByRole("link", { name: "Make a credit note" }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Make a credit note" });
  await form.getByRole("radio", { name: "Only some of it" }).check();
  await form.getByLabel(`How many come back: ${RICE}`).fill("11");
  await expect(form.getByText(/not possible for what is left/)).toBeVisible();
  await form.getByLabel(`How many come back: ${RICE}`).fill("2");
  // Two of ten: 60.80 and 16% of it, 9.728.
  await expect(form.getByText("US$70.53", { exact: true })).toBeVisible();
  await form.getByLabel("Why?").fill("Two bags were wet");
  await fits(page, [testInfo, "finance-credit-form"]);
  await form.getByRole("button", { name: "Make the credit note" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Credit note CN-/ })).toBeVisible();
  await expect(page.getByRole("article")).toContainText("US$70.53");
  await fits(page, [testInfo, "finance-credit-note"]);

  // The customer has this and the 22.36 that were too much.
  await open(page, `/counterparties?q=${encodeURIComponent(CUSTOMER)}`);
  await page.getByRole("link", { name: CUSTOMER }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: CUSTOMER })).toBeVisible();
  const customer = page.url();
  const credit = page.getByRole("listitem").filter({ hasText: "US$70.53" });
  await expect(page.getByRole("listitem").filter({ hasText: "US$22.36" })).toBeVisible();
  await fits(page, [testInfo, "finance-customer"]);
  await credit.getByRole("link", { name: "Give money back" }).click();
  await page.waitForLoadState("networkidle");
  const back = page.getByRole("form", { name: "Give money back" });
  await back.getByRole("textbox", { name: "How much you give back" }).fill("80");
  await back.getByLabel("Paid from").selectOption({ label: "Bank account (USD)" });
  await back.getByLabel("How you pay it").selectOption({ label: "Bank" });
  await back.getByRole("button", { name: "Save" }).click();
  await expect(back.getByRole("alert").first()).toBeVisible();
  await back.getByRole("textbox", { name: "How much you give back" }).fill("70.53");
  await back.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("The money you gave back is written down.")).toBeVisible();
  await open(page, customer);
  await expect(page.getByRole("listitem").filter({ hasText: "US$22.36" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Give money back" })).toHaveCount(1);

  await page.getByRole("button", { name: "Send the statement" }).click();
  await expect(page.getByRole("dialog")).toContainText("private link");
  await pdfOf(
    page,
    await page.getByRole("dialog").getByRole("link", { name: "Open the PDF" }).getAttribute("href"),
  );
});

test("staff sell only when the Owner lets them, and never cancel or give back", async ({
  browser,
}, testInfo) => {
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();
  const [owner, staff] = await Promise.all([visitor(), visitor()]);
  await Promise.all([signInAs(owner, "owner"), signInAs(staff, "staff")]);
  await open(owner, "/settings/selling");
  const row = owner.getByRole("row", { name: /Fatu Kamara/ });
  const right = row.getByRole("button", { name: /Selling/ });
  const stop = right.filter({ hasText: "Stop" });
  // From a first try.
  if (await stop.isVisible()) {
    await stop.click();
    await expect(stop).toBeHidden();
  }
  for (const path of ["/invoices", "/invoices/new", "/invoices/pay", invoice]) {
    await open(staff, path);
    await expect(staff.getByRole("link", { name: "New invoice" })).toHaveCount(0);
    await expect(staff.getByRole("form")).toHaveCount(0);
  }
  const file = await staff.request.get(
    `/invoices/file${invoice.replace("invoices", "invoice")}/pdf`,
  );
  expect(file.headers()["content-type"]).not.toBe("application/pdf");

  await right.click();
  await expect(stop).toBeVisible();
  await open(staff, "/");
  await expect(staff.getByRole("link", { name: "New invoice" }).first()).toBeVisible();
  await open(staff, "/invoices/new");
  const form = staff.getByRole("form", { name: "New invoice" });
  await form.getByRole("combobox", { name: "Customer" }).selectOption({ label: CUSTOMER });
  await line(staff, "Item").fill(RICE);
  await form.getByRole("button", { name: "Save, finish later" }).click();
  await expect(staff.getByRole("heading", { level: 1 })).toHaveText("Invoice, not finished");
  await open(staff, invoice);
  await expect(staff.getByRole("article")).toBeVisible();
  for (const name of ["Make a credit note", "Cancel the invoice"])
    await expect(staff.getByText(name)).toHaveCount(0);
  await open(staff, `${invoice}/credit`);
  await expect(staff.getByRole("form")).toHaveCount(0);
  await stop.click();
  await expect(stop).toBeHidden();
  await Promise.all([owner.context().close(), staff.context().close()]);
});

test("the lists show ten at a time, on every size", async ({ page }, testInfo) => {
  await signInAs(page, "accountant");
  for (const [path, name] of [
    ["/invoices", "Invoices"],
    ["/invoices/quotes", "Quotes"],
    ["/invoices/credit-notes", "Credit notes"],
    ["/invoices/items", "What you sell"],
  ] as const) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    expect(await page.locator("tbody tr").count()).toBeLessThanOrEqual(10);
    await fits(page, [testInfo, `finance-list${path.replaceAll("/", "-")}`]);
  }
});
