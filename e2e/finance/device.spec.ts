// Work without internet (docs/finance-plan.md, F11): a device of the business writes down every
// kind of work while the internet is cut, everything reaches the books once and in order, and
// nobody opens a copy that is not theirs (FIN-18, FIN-38, FIN-40, FIN-42, FIN-43, FIN-86).
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "../helpers";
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
import { back, cutAt, open, signInAs, withoutTax } from "./helpers";

const PIN = "482913";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** The browser was closed or killed: the page could not hand its key to the next one. */
async function closeApp(page: Page) {
  await page.evaluate(() => {
    ServiceWorker.prototype.postMessage = () => undefined;
  });
}
/** An expense on the desk of the device. */
async function spend(page: Page, note: string, amount: string) {
  await go(page, "/transactions/new?type=expense", "Write down money out");
  const form = page.getByRole("form", { name: "Write down money out" });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill(amount);
  await form.getByLabel("Paid from").selectOption({ label: "Cash box (USD)" });
  await form.getByLabel("What it was for").selectOption({ label: "Transport and travel" });
  await form.getByLabel("Note").fill(note);
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
}
const inBooks = async (page: Page, note: string, amount: string) => {
  await open(page, `/transactions?type=expense`);
  const row = page.getByRole("row", { name: new RegExp(note) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(amount);
};
async function sell(page: Page, title: string, item: string) {
  const form = page.getByRole("form", { name: title });
  await form
    .getByRole("combobox", { name: "Customer" })
    .selectOption({ label: "Kollie Supermarket" });
  await form.getByLabel("Item, line 1").fill(item);
  await form.getByLabel("Quantity, line 1").fill("1.5");
  await form.getByLabel("Price, line 1").fill("22.50");
  await withoutTax(page);
  await form.getByRole("button", { name: /^Finish/ }).click();
  await expect(page.getByText(/^(Saved on this device|Invoice .* is ready)/)).toBeVisible();
}
/** By a link of the page, as a person does it. */
async function press(page: Page, name: string, title: string | RegExp) {
  await page.getByRole("main").getByRole("link", { name, exact: true }).first().click();
  await heading(page, title);
}
const waitingList = (page: Page) =>
  page.getByRole("region", { name: "Waiting to be sent" }).getByRole("listitem");

test("a day without internet: everything is written down, and arrives once", async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  const name = `Shop phone ${mark()}`;
  await ownerDevice(page, name);
  // The rules for a word that only this device knows.
  const opening = page.getByRole("form", { name: "How it opens without internet" });
  await opening.getByLabel("Password for this device").fill("short");
  await opening.getByRole("button", { name: "Save" }).click();
  await expect(opening.getByText("This is too short")).toBeVisible();
  await chooseWord(page, "Password", PASSWORD);
  await expectNoSeriousA11yViolations(page);

  // Any page, at its own address. The key comes from the page before.
  await cutAt(page, "/", "No internet");
  await expect(page.getByRole("navigation", { name: "Main" }).first()).toBeVisible();
  await expect(page.getByText("Everything is sent.")).toBeVisible();

  // An expense for somebody nobody knows yet, with a photo.
  await press(page, "Money out", "Write down money out");
  const money = page.getByRole("form", { name: "Write down money out" });
  await money.getByRole("button", { name: /^Save/ }).click();
  await expect(money.getByText("Enter an amount above zero").first()).toBeVisible();
  await money.getByRole("textbox", { name: "Amount", exact: true }).fill("12.50");
  await money.getByLabel("Paid from").selectOption({ label: "Cash box (USD)" });
  await money.getByLabel("What it was for").selectOption({ label: "Transport and travel" });
  await money.getByLabel("Paid to").selectOption({ label: "Someone new" });
  const supplier = `Diesel shop ${name}`;
  await money.getByLabel("Their name").fill(supplier);
  await money
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await money.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await expect(waitingList(page)).toHaveCount(2);

  // A quote, and an invoice with the number of this device.
  await go(page, "/invoices/quotes/new", "New quote");
  await sell(page, "New quote", `Quote ${name}`);
  await expect(page.getByRole("article")).toContainText(`Quote ${name}`);
  await go(page, "/invoices/new", "New invoice");
  await sell(page, "New invoice", `Rice ${name}`);
  const made = page.getByText(/^Invoice INV-[A-Z]+-000001 is ready/);
  await expect(made).toBeVisible();
  const number = /INV-[A-Z]+-\d+/.exec(await made.innerText())?.[0] ?? "";
  await expect(page.getByRole("article")).toContainText(number);
  await fits(page, testInfo, "finance-device-invoice");
  // The customer gets it at once, as a file.
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as PDF" }).click();
  const pdf = await (await file).path();
  expect((await readFile(pdf)).subarray(0, 5).toString()).toBe("%PDF-");

  // Its payment, a bill of the new supplier and a cash count.
  await go(page, "/invoices/pay", "Payment received");
  await page.getByLabel("Who paid?").selectOption({ label: "Kollie Supermarket" });
  await page.getByRole("button", { name: "Next" }).click();
  const pay = page.getByRole("form", { name: "Payment received" });
  await expect(pay.getByText(number)).toBeVisible();
  await pay.getByRole("textbox", { name: "How much came in" }).fill("20");
  await pay.getByLabel("Paid into").selectOption({ label: "Cash box (USD)" });
  await pay.getByRole("button", { name: "Save the payment" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await go(page, "/bills/new", "New bill");
  const bill = page.getByRole("form", { name: "New bill" });
  await bill.getByRole("combobox", { name: "Supplier" }).selectOption({ label: supplier });
  await bill.getByLabel("Item, line 1").fill("Diesel, 20 l");
  await bill.getByLabel("Price, line 1").fill("30");
  await bill.getByLabel("Counts as, line 1").selectOption({ label: "Transport and travel" });
  await withoutTax(page);
  await bill.getByRole("button", { name: "Save the bill" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await go(page, "/hours/new", "Write down hours");
  const hours = page.getByRole("form", { name: "Write down hours" });
  await hours.getByLabel("Who worked").selectOption({ label: "Boima Toe" });
  await hours.getByRole("textbox", { name: "Hours", exact: true }).fill("2:15");
  await hours.getByLabel("What was done").fill(name);
  await hours.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await go(page, "/accounts", "Cash and bank");
  await page
    .getByRole("region", { name: "Which cash box?" })
    .getByRole("link", { name: /^Cash box/ })
    .first()
    .click();
  await heading(page, "Count the cash");
  const count = page.getByRole("form", { name: "Count the cash" });
  await count.getByLabel(/^Counted in total/).fill("100");
  await count.getByLabel(/^Why is there a difference/).fill(name);
  await count.getByRole("button", { name: "Save the count" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  await go(page, "/", "No internet");
  await expect(waitingList(page)).toHaveCount(8);
  await fits(page, testInfo, "finance-device-home");

  // The reports count it already. What needs the server says so.
  await go(page, "/reports/profit", "Profit and loss");
  await expect(page.getByText("5 entries that wait on this device are counted too.")).toBeVisible();
  await fits(page, testInfo, "finance-device-profit");
  await go(page, "/payroll", "This page needs the internet");

  // Closed and opened again: the word is asked, and everything is still there.
  await closeApp(page);
  await cutAt(page, "/transactions", "Open your books");
  await expectNoSeriousA11yViolations(page);
  const unlock = page.getByRole("form", { name: "Open your books" });
  await unlock.getByLabel("Password for this device").fill("not the password");
  await unlock.getByRole("button", { name: "Open" }).click();
  await expect(unlock.getByText(/^This is not right\. 9 tries are left/)).toBeVisible();
  await unlock.getByLabel("Password for this device").fill(PASSWORD);
  await unlock.getByRole("button", { name: "Open" }).click();
  await heading(page, "Money in and out");
  await expect(waitingList(page)).toHaveCount(2);

  // The internet is back: it all arrives, in order and once.
  await back(page);
  await expect(page.locator('[data-state="online"]')).toBeVisible({ timeout: 30_000 });
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });
  await open(page, `/transactions?type=expense`);
  const spent = page.getByRole("row", { name: new RegExp(supplier) });
  await expect(spent).toHaveCount(1);
  await expect(spent).toContainText("12.50");
  await spent.getByRole("link").first().click();
  await expect(page.getByRole("main").getByRole("img").first()).toBeVisible();
  await open(page, "/invoices");
  const row = page.getByRole("row", { name: new RegExp(number) });
  await expect(row).toHaveCount(1);
  await row.getByRole("link").first().click();
  await heading(page, `Invoice ${number}`);
  await expect(page.getByRole("region", { name: "Money" })).toContainText("US$20.00");
  await open(page, "/bills");
  await expect(page.getByRole("row", { name: new RegExp(supplier) })).toHaveCount(1);
  await open(page, "/hours");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(1);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("2 h 15 min");
});

test("staff ask, the owner allows, and ten wrong PINs remove the copy", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const name = `Van ${mark()}`;
  await signInAs(page, "staff");
  await open(page, "/device");
  await page.getByLabel("Name of this device").fill(name);
  await page.getByRole("button", { name: "Ask the owner" }).click();
  await expect(page.getByRole("heading", { name: "The owner has to agree first" })).toBeVisible();
  // Until then it gets nothing.
  expect((await page.request.post("/api/books/contact", { data: {} })).status()).not.toBe(200);

  const owner = await other(browser, "owner");
  await open(owner, "/settings/devices");
  const row = owner.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Fatu Kamara");
  await fits(owner, testInfo, "finance-devices");
  const rules = owner.getByRole("form", { name: "Rules" });
  await rules.getByRole("button", { name: "Save" }).click();
  await expect(rules.getByText("Saved.")).toBeVisible();
  await row.getByRole("button", { name: "Allow", exact: true }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Allow", exact: true }).click();
  await expect(row).toContainText("In use");

  await open(page, "/device");
  const form = page.getByRole("form", { name: "How it opens without internet" });
  await form.getByLabel("PIN for this device").fill("123456");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Choose other digits")).toBeVisible();
  await chooseWord(page, "PIN", PIN);
  await page.evaluate(() => navigator.serviceWorker.ready);

  await cutAt(page, "/", "No internet");
  // Staff see no reports and no accounts, and nothing of them is on the device.
  await expect(page.getByRole("link", { name: "Reports" })).toHaveCount(0);
  await spend(page, name, "3.75");
  await go(page, "/reports/profit", "This page needs the internet");

  await closeApp(page);
  await cutAt(page, "/", "Open your books");
  const unlock = page.getByRole("form", { name: "Open your books" });
  for (let left = 9; left >= 0; left--) {
    await unlock.getByLabel("PIN for this device").fill("111222");
    await unlock.getByRole("button", { name: "Open" }).click();
    if (left > 0)
      await expect(
        unlock.getByText(left === 1 ? /One more try/ : new RegExp(`${left} tries are left`)),
      ).toBeVisible();
  }
  await heading(page, "The copy on this device was removed");
  await expect(page.getByText("1 entry is still here and not sent.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // What was written down is not lost: with internet and the sign-in it goes on.
  await back(page);
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });
  await inBooks(page, name, "3.75");
  await confirmClose(owner, name, "The van is sold");
  await owner.context().close();
});

async function confirmClose(owner: Page, name: string, why: string) {
  await open(owner, "/settings/devices");
  const row = owner.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: "Close", exact: true }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("textbox").fill(why);
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText(why);
}

test("a closed device gives up its copy, and its file goes into the books", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const name = `Lost phone ${mark()}`;
  await ownerDevice(page, name);
  await chooseWord(page, "Password", PASSWORD);
  await cutAt(page, "/", "No internet");
  await spend(page, name, "8.20");

  const owner = await other(browser, "owner");
  await confirmClose(owner, name, "Lost in a taxi");
  await back(page);
  await expect(async () => {
    await page.goto("/device");
    await expect(
      page.getByRole("heading", { name: "This device may not work without internet any more" }),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(/^1 entry was not sent/)).toBeVisible();
  await fits(page, testInfo, "finance-device-closed");
  const waits = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup file" }).click();
  const file = await (await waits).path();
  // Nobody can read in it what was paid.
  expect(await readFile(file, "utf8")).not.toContain("Transport");

  const put = owner.getByRole("form", { name: "Backup file" });
  await put.locator('input[type="file"]').setInputFiles({
    name: "wrong.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await put.getByRole("button").last().click();
  await expect(put.getByRole("alert").first()).toBeVisible();
  // Twice, because nobody remembers whether it was done already.
  for (let i = 0; i < 2; i++) {
    await put.locator('input[type="file"]').setInputFiles({
      name: "not-sent.json",
      mimeType: "application/json",
      buffer: await readFile(file),
    });
    await put.getByRole("button").last().click();
    await expect(put.getByText(/^1 entry/)).toBeVisible();
  }
  await inBooks(owner, name, "8.20");
  await owner.context().close();
});

test("a finger opens the books, and signing out without internet removes them", async ({
  page,
}) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const options = {
    protocol: "ctap2",
    ctap2Version: "ctap2_1",
    transport: "internal",
    hasResidentKey: true,
    hasUserVerification: true,
    hasPrf: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  } as const;
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options });
  const name = `Tablet ${mark()}`;
  await ownerDevice(page, name);
  await page.getByRole("button", { name: "Use finger or face" }).click();
  await expect(page.getByText("Opens with your finger or face")).toBeVisible();

  await closeApp(page);
  await cutAt(page, "/invoices", "Open your books");
  await page.getByRole("button", { name: "Open with finger or face" }).click();
  await heading(page, "Invoices");
  await spend(page, name, "1.10");

  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: /Musu Johnson/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await heading(page, "The copy on this device was removed");
  await expect(page.getByText("1 entry is still here and not sent.")).toBeVisible();
  // The session ends with the first request, and the entry goes after signing in again.
  await back(page);
  await open(page, "/transactions");
  expect(new URL(page.url()).pathname).toBe("/login");
  await signInAs(page, "owner");
  await open(page, "/device");
  await expect(page.getByText("Everything is sent.")).toBeVisible({ timeout: 20_000 });

  // Somebody else's finger opens nothing.
  await page.getByRole("button", { name: "Use finger or face" }).click();
  await expect(page.getByText("Opens with your finger or face")).toBeVisible();
  await inBooks(page, name, "1.10");
  await closeApp(page);
  await cutAt(page, "/invoices", "Open your books");
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
  await page.getByRole("button", { name: "Open with finger or face" }).click();
  await expect(page.getByText("This did not work. Please try again.")).toBeVisible();
});
