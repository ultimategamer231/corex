// "Needs attention" and who wins (docs/finance-plan.md, F12): work of a device that cannot be
// booked is corrected by the office and booked once, and nothing two people changed is lost
// (FIN-37, FIN-41, OFF-03).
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
import { back, confirm, cutAt, open, signInAs, withoutTax } from "./helpers";

const main = (page: Page) => page.getByRole("main");

async function bill(page: Page, number: string, price: string) {
  const form = page.getByRole("form", { name: "New bill" });
  await form
    .getByRole("combobox", { name: "Supplier" })
    .selectOption({ label: "Paynesville Hardware" });
  await form.getByLabel("Number on the bill").fill(number);
  await form.getByLabel("Item, line 1").fill(`Nails ${number}`);
  await form.getByLabel("Price, line 1").fill(price);
  await form.getByLabel("Counts as, line 1").selectOption({ label: "Transport and travel" });
  await withoutTax(page);
  await form.getByRole("button", { name: "Save the bill" }).click();
}
async function newCustomer(page: Page, name: string) {
  await open(page, "/counterparties/new");
  const add = page.getByRole("form", { name: "Add a customer or supplier" });
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Kind").selectOption({ label: "Customer" });
  await add.getByLabel("Phone").fill("0770 111");
  await add.getByRole("button", { name: "Add a customer or supplier" }).click();
  await heading(page, name);
}
async function invoice(page: Page, customer: string, item: string, price: string) {
  await open(page, "/invoices/new");
  const form = page.getByRole("form", { name: "New invoice" });
  await form.getByRole("combobox", { name: "Customer" }).selectOption({ label: customer });
  await form.getByLabel("Item, line 1").fill(item);
  await form.getByLabel("Price, line 1").fill(price);
  await withoutTax(page);
}
async function pay(page: Page, customer: string, amount: string) {
  await page.getByLabel("Who paid?").selectOption({ label: customer });
  await page.getByRole("button", { name: "Next" }).click();
  const form = page.getByRole("form", { name: "Payment received" });
  await form.getByRole("textbox", { name: "How much came in" }).fill(amount);
  await form.getByLabel("Paid into").selectOption({ label: "Cash box (USD)" });
  await form.getByRole("button", { name: "Save the payment" }).click();
}

test("the office corrects what could not be booked, and answers about a payment", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const name = mark();
  // Never the amount of an earlier try: a bill that looks like another one is asked about.
  const price = (more: number) => ((Date.now() % 50_000) / 100 + more).toFixed(2);
  await ownerDevice(page, `Counter ${name}`);
  await chooseWord(page, "Password", PASSWORD);
  await page.waitForTimeout(1_000);
  await cutAt(page, "/", "No internet");
  await go(page, "/bills/new", "New bill");
  await bill(page, `N-${name}`, price(1_000));
  await expect(page.getByText("Saved on this device.")).toBeVisible();

  // Meanwhile in the office: the same number of the same supplier.
  const office = await other(browser, "accountant");
  await open(office, "/bills/new");
  await bill(office, `N-${name}`, price(10));
  await expect(office.getByText("The bill is saved.")).toBeVisible();
  await back(page);
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });

  // The home page names it, the list says why, and the page of it shows what stands in it.
  await open(office, "/");
  await expect(office.getByRole("link", { name: /needs? attention/ })).toBeVisible();
  await open(office, "/attention");
  const row = office.getByRole("row", { name: new RegExp(`Counter ${name}`) });
  await expect(row).toContainText("This bill is already here");
  await fits(office, testInfo, "finance-attention");
  await row.getByRole("link").first().click();
  await heading(office, "Bill, Paynesville Hardware");
  await expect(main(office)).toContainText(`Nails N-${name}`);
  await expect(main(office)).toContainText(`Counter ${name}`);
  await fits(office, testInfo, "finance-attention-work");
  const correct = office.getByRole("form", { name: "Correct it and book it" });
  await correct.getByRole("button", { name: "Book it" }).click();
  await expect(correct.getByText(/^This bill is already here/)).toBeVisible();
  await correct.getByLabel("Number on the bill").fill(`N-${name}-2`);
  await correct.getByRole("button", { name: "Book it" }).click();
  await expect(office.getByText("It is booked.")).toBeVisible();
  await expect(main(office)).toContainText(`N-${name} became N-${name}-2`);
  await fits(office, testInfo, "finance-attention-settled");
  await office.getByRole("link", { name: "Look at it" }).click();
  await heading(office, `Bill N-${name}-2`);

  // Staff see no work of others here.
  const staff = await other(browser, "staff");
  await open(staff, "/attention");
  await expect(staff.getByText("Nothing needs your attention.")).toBeVisible();
  await staff.context().close();
  await office.context().close();
});

test("a payment that came twice is asked about", async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const name = mark();
  const customer = `Korto ${name}`;
  const office = await other(browser, "accountant");
  await newCustomer(office, customer);
  await invoice(office, customer, "Sugar", "64.20");
  await office.getByRole("button", { name: "Finish and send" }).click();
  await expect(office.getByText(/^Finished\. Now send it/)).toBeVisible();
  await ownerDevice(page, `Till ${name}`);
  await chooseWord(page, "Password", PASSWORD);
  await page.waitForTimeout(1_000);
  await cutAt(page, "/invoices/pay", "Payment received");
  await pay(page, customer, "64.20");
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await open(office, "/invoices/pay");
  await pay(office, customer, "64.20");
  await expect(office.getByText("The payment is written down.")).toBeVisible();
  await back(page);
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });

  await open(office, "/attention");
  const row = office.getByRole("row", { name: new RegExp(customer) });
  await expect(row).toContainText("US$64.20");
  await expect(row).toContainText("Was this the same payment?");
  await row.getByRole("link").first().click();
  await expect(main(office)).toContainText(
    "The invoice was paid already when this payment arrived.",
  );
  await fits(office, testInfo, "finance-attention-payment");
  await confirm(office, "Yes, take this one back", "Yes, take this one back");
  await expect(office.getByText("The payment is taken back.")).toBeVisible();
  await office.context().close();
});

test("two people change the same customer, and both values stay until somebody chooses", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const name = `Clara ${mark()}`;
  await signInAs(page, "accountant");
  await newCustomer(page, name);
  const at = new URL(page.url()).pathname;
  const owner = await other(browser, "owner");
  for (const p of [page, owner]) await open(p, `${at}/edit`);
  await owner.getByLabel("Phone").fill("0770 222");
  await owner.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText("Saved.", { exact: true })).toBeVisible();
  // The accountant changed the address too: nobody else did, so it counts.
  await page.getByLabel("Phone").fill("0770 333");
  await page.getByLabel("Address").fill("Broad Street");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/^Saved, but somebody else had changed this/)).toContainText("Phone");
  await expect(main(page)).toContainText("0770 222");
  await expect(main(page)).toContainText("Broad Street");
  await page.getByRole("link", { name: "Look at both" }).click();
  const both = page.getByRole("listitem", { name: `Phone of ${name}` });
  await expect(both).toContainText("Changed by Musu Johnson");
  await expect(both).toContainText("0770 333");
  await fits(page, testInfo, "finance-conflicts");
  await both.getByRole("button", { name: "Use this instead" }).click();
  await expect(both).toBeHidden();
  await open(page, at);
  await expect(main(page)).toContainText("0770 333");
  await owner.context().close();
});

test("two people change the same draft, and both versions stay", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const name = mark();
  await signInAs(page, "accountant");
  await invoice(page, "Sinkor Bakery", `Flour ${name}`, "10");
  await page.getByRole("button", { name: "Save, finish later" }).click();
  await expect(page.getByText(/^Saved\. Your customer/)).toBeVisible();
  const at = new URL(page.url()).pathname;
  const owner = await other(browser, "owner");
  for (const p of [page, owner]) await open(p, `${at}/edit`);
  await owner.getByLabel("Price, line 1").fill("12");
  await owner.getByRole("button", { name: "Save, finish later" }).click();
  await expect(owner.getByText(/^Saved\. Your customer/)).toBeVisible();
  await page.getByLabel("Item, line 1").fill(`Fine flour ${name}`);
  await page.getByRole("button", { name: "Save, finish later" }).click();
  await expect(page.getByText(/^Somebody else changed this draft/)).toBeVisible();
  await expect(page.getByRole("article")).toContainText("12.00");
  await fits(page, testInfo, "finance-draft-versions");
  await page.getByRole("link", { name: "Open this version" }).click();
  await expect(page.getByLabel("Item, line 1")).toHaveValue(`Fine flour ${name}`);
  await expect(page.getByLabel("Price, line 1")).toHaveValue("10.00");
  await page.getByRole("button", { name: "Save, finish later" }).click();
  await expect(page.getByRole("article")).toContainText(`Fine flour ${name}`);
  await expect(page.getByText("Another version")).toBeHidden();
  await owner.context().close();
});
