// A payment run from its bills to what the bank did: new payment details need a second person, the one who
// prepared cannot approve, the file for the bank, one payment that failed, and the same again through a
// (pretend) payment company (FIN-47 to FIN-50). Everything is new on every try, so a second one starts clean.
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, PASSWORD, signInAs, withoutTax } from "./helpers";

test.describe.configure({ mode: "serial" });

const KEY = "only-the-pretend-company-knows-it";
let run = "";
let bank = "";
let mill = "";
let port = "";
/** The pages of the run, and of the bill whose payment fails. */
let runAt = "";
let failedAt = "";
let server: Server;
/** What the pretend company was asked to pay, and how often. */
const asked: { number: string; amount_minor: number }[][] = [];

type Asked = { transfers: { id: string; number: string; amount_minor: number }[] };
test.beforeAll(async () => {
  server = createServer((request, response) => {
    let text = "";
    request.on("data", (part: Buffer) => (text += part.toString()));
    request.on("end", () => {
      const known = request.headers.authorization === `Bearer ${KEY}`;
      response.writeHead(known ? 200 : 401, { "Content-Type": "application/json" });
      if (!known) return void response.end(JSON.stringify({ said: KEY }));
      const { transfers } = JSON.parse(text) as Asked;
      asked.push(transfers);
      // The first time it does not know yet.
      const state = asked.length === 1 ? "sent" : "paid";
      response.end(
        JSON.stringify({
          transfers: transfers.map((t) => ({ id: t.id, state, reference: "PC-1" })),
        }),
      );
    });
  });
  await new Promise<void>((ready) => server.listen(4797, "127.0.0.1", ready));
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

const fits = async (page: Page, info: TestInfo, name: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) await saveScreenshot(page, info, `${name}-${width}`);
  }
  await setWidth(page, 1440);
};
const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
/** Opens the small form behind a button, fills it and sends it. */
async function inDialog(page: Page, button: string | RegExp, fill: Record<string, string>) {
  await page.getByRole("button", { name: button }).first().click();
  const dialog = page.getByRole("dialog");
  for (const [label, value] of Object.entries(fill)) await dialog.getByLabel(label).fill(value);
  await dialog.locator('button[type="submit"]').click();
  return dialog;
}

async function writeBill(page: Page, supplier: string, number: string, price: string) {
  await open(page, "/bills/new");
  const form = page.getByRole("form", { name: "New bill" });
  const who = form.getByRole("combobox", { name: "Supplier" });
  const isNew = (await who.getByRole("option", { name: supplier, exact: true }).count()) === 0;
  await who.selectOption({ label: isNew ? "Someone new" : supplier });
  if (isNew) await form.getByLabel("Name of the new supplier").fill(supplier);
  await form.getByLabel("Number on the bill").fill(number);
  await page.getByLabel("Item, line 1").fill("Rice, 25 kg bag");
  await page.getByLabel("Price, line 1").fill(price);
  await page.getByLabel("Counts as, line 1").selectOption({ label: "Cost of goods sold" });
  await withoutTax(page);
  await form.getByRole("button", { name: "Save the bill" }).click();
  await h1(page, `Bill ${number}`);
  return new URL(page.url()).pathname;
}

async function newRun(page: Page) {
  await open(page, "/paying/new");
  await page.getByLabel("Pay from").selectOption({ label: `${bank} (USD)` });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("form", { name: "New payment run" })).toBeVisible();
  await page.waitForLoadState("networkidle");
}
/** The list has ten bills on a page; the new ones are due last. */
async function find(page: Page, name: string) {
  const box = page.getByRole("checkbox", { name: `Pay ${name}` });
  const next = page.getByRole("button", { name: /^Next/ }).first();
  while (!(await box.isVisible()) && (await next.isVisible()) && (await next.isEnabled()))
    await next.click();
  return box;
}

test("nothing can be paid to new details before a second person confirmed them", async ({
  page,
}, info) => {
  run = Date.now().toString(36).toUpperCase();
  bank = `Paying ${run}`;
  mill = `Rice Mill ${run}`;
  port = `Port Agents ${run}`;
  await signInAs(page, "accountant");
  await open(page, "/accounts/new");
  const account = page.getByRole("form", { name: "Add an account" });
  await account.getByRole("textbox", { name: "Name" }).fill(bank);
  await account.getByLabel("Kind").selectOption({ label: "Bank" });
  await account.getByLabel("How much is in it").fill("1000");
  await account.getByRole("button", { name: /^(Save|Add)/ }).click();
  await h1(page, "Cash and bank");

  await writeBill(page, mill, `M1-${run}`, "100");
  const second = await writeBill(page, mill, `M2-${run}`, "50.50");
  failedAt = await writeBill(page, port, `P1-${run}`, "80");

  await newRun(page);
  const box = await find(page, `${mill}, M1-${run}`);
  await expect(box).toBeDisabled();
  await expect(
    page.getByRole("link", { name: new RegExp(`^Add them.*${mill}`) }).first(),
  ).toBeVisible();

  for (const [at, who, number] of [
    [second, mill, "00 123-456"],
    [failedAt, port, "00 777-888"],
  ] as const) {
    await open(page, at);
    await page.getByRole("link", { name: who, exact: true }).first().click();
    await h1(page, who);
    await page.waitForLoadState("networkidle");
    await inDialog(page, "Add payment details", {
      "Bank or company": "LBDI",
      "Name on the account": who,
      "Account or phone number": number,
    });
    const card = page.getByRole("region", { name: "Where we pay to" });
    await expect(card.getByText("Waits to be confirmed")).toBeVisible();
    // Who wrote them down cannot confirm them.
    await expect(card.getByText(/^You wrote these/)).toBeVisible();
    await expect(card.getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
  }
  await fits(page, info, "finance-payee");
  await newRun(page);
  await expect(await find(page, `${mill}, M1-${run}`)).toBeDisabled();
});

test("the Owner confirms the details, and sets up the file for the bank", async ({
  page,
}, info) => {
  await signInAs(page, "owner");
  await open(page, "/");
  await expect(page.getByText(/new payment details to confirm/i).first()).toBeVisible();
  await open(page, "/paying/details");
  await fits(page, info, "finance-payees");
  for (const number of ["00 123-456", "00 777-888"]) {
    const row = page.getByRole("row", { name: new RegExp(`${run}.*${number}`) });
    await row.getByRole("button", { name: /^Confirm/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expect(row).toHaveCount(0);
  }
  await open(page, "/settings/paying");
  const own = page.getByRole("listitem").filter({ hasText: bank });
  await own.getByRole("button", { name: /^Change/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Kind of file").selectOption({ label: "CSV" });
  await dialog.getByLabel("Between the columns").selectOption({ label: "Semicolon" });
  await dialog.getByLabel("Its name").first().fill("Beneficiary");
  await fits(page, info, "finance-pay-file");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(own.getByText(/^CSV: Beneficiary, /)).toBeVisible();
});

test("a run is prepared once, and only somebody else approves it", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await newRun(page);
  for (const name of [`${mill}, M1-${run}`, `${mill}, M2-${run}`, `${port}, P1-${run}`])
    await (await find(page, name)).check();
  // Only a part of one bill, and never more than what is open.
  const part = page.getByLabel(`Amount for ${port}, P1-${run}`);
  await expect(part).toHaveValue("80.00");
  await part.fill("81");
  await expect(page.getByText("This is more than what is open")).toBeVisible();
  await part.fill("80");
  await expect(page.getByText("US$230.50")).toBeVisible();
  await expect(page.getByText("3 chosen")).toBeVisible();
  await fits(page, info, "finance-run-form");
  await page.getByRole("button", { name: "Send for approval" }).dblclick();
  await h1(page, /^Payment run \d+$/);
  runAt = new URL(page.url()).pathname;
  // Two bills of one supplier are one payment.
  const payments = page.getByRole("region", { name: "Payments" }).getByRole("row");
  await expect(payments).toHaveCount(3);
  await expect(payments.filter({ hasText: mill })).toContainText("US$150.50");
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByText(/^Waits for the Owner/)).toBeVisible();
  await fits(page, info, "finance-run-waiting");
  // The same bill is not offered again.
  await newRun(page);
  await expect(await find(page, `${mill}, M1-${run}`)).toHaveCount(0);
  await open(page, failedAt);
  await expect(page.getByText(/^This bill is in payment run \d+/)).toBeVisible();
});

test("the Owner approves with the password", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, runAt);
  await expect(page.getByText("Look at these before you approve")).toBeVisible();
  const dialog = await inDialog(page, "Approve", { "Your password": "not-the-password" });
  await expect(dialog.getByText(/password/i).last()).toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Your password").fill(PASSWORD);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Approved by /).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("the file for the bank, one payment paid and one that failed", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, runAt);
  const coming = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download the file" }).click();
  const file = await coming;
  expect(file.suggestedFilename()).toMatch(/^payment-run-\d+\.csv$/);
  const lines = (await readFile(await file.path(), "utf8")).replace(/^\uFEFF/, "").split("\r\n");
  expect(lines[0]).toMatch(/^Beneficiary;/);
  expect(lines.find((l) => l.startsWith(mill))).toContain("150.50");
  expect(lines.find((l) => l.startsWith(port))).toContain("80.00");

  await open(page, runAt);
  await expect(page.getByText(/downloaded this file on/)).toBeVisible();
  await fits(page, info, "finance-run-to-pay");
  const row = (who: string) => page.getByRole("row", { name: new RegExp(who) });
  await row(mill).getByRole("button", { name: /^Paid/ }).click();
  let dialog = page.getByRole("dialog");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByText("Enter the reference of the bank")).toBeVisible();
  await dialog.getByLabel("Reference of the bank").fill(`BT-${run}`);
  await dialog.locator('button[type="submit"]').dblclick();
  await expect(dialog).toBeHidden();
  await expect(row(mill)).toContainText(`Reference BT-${run}`);
  await row(port)
    .getByRole("button", { name: /^Failed/ })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Why it failed").fill("Account closed");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
  await expect(row(port)).toContainText("Account closed");
  await expect(page.getByText("Finished", { exact: true })).toBeVisible();
  await expect(page.getByText("1 paid", { exact: true })).toBeVisible();
  await fits(page, info, "finance-run-done");

  // What failed is open again; what was paid left the bank once.
  await open(page, failedAt);
  await expect(page.getByText("To pay", { exact: true }).first()).toBeVisible();
  await open(page, "/accounts");
  await expect(page.getByRole("row", { name: new RegExp(bank) })).toContainText("849.50");
});

test("a payment company pays a run, and its key is never shown", async ({ page, browser }) => {
  await signInAs(page, "owner");
  await open(page, "/settings/paying");
  const own = page.getByRole("listitem").filter({ hasText: bank });
  await own.getByRole("button", { name: "Connect Pretend payments" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Access key").fill(KEY);
  await dialog.locator('button[type="submit"]').click();
  await expect(own.getByRole("button", { name: "Disconnect" })).toBeVisible();
  expect(await page.content()).not.toContain(KEY);

  const other = await browser.newContext();
  const accountant = await other.newPage();
  await signInAs(accountant, "accountant");
  await newRun(accountant);
  await (await find(accountant, `${port}, P1-${run}`)).check();
  await accountant.getByRole("button", { name: "Send for approval" }).click();
  await h1(accountant, /^Payment run \d+$/);
  const at = new URL(accountant.url()).pathname;

  await open(page, at);
  await inDialog(page, "Approve", { "Your password": PASSWORD });
  await expect(page.getByText(/Approved by /).first()).toBeVisible();

  await open(accountant, at);
  await inDialog(accountant, "Send to Pretend payments", {});
  await expect(accountant.getByText("On its way", { exact: true })).toBeVisible();
  // On its way: nobody can mark it by hand, make a file or change it.
  await expect(accountant.getByRole("button", { name: /^(Paid|Failed)/ })).toHaveCount(0);
  await expect(accountant.getByRole("link", { name: /^Download/ })).toHaveCount(0);
  await expect(accountant.getByRole("button", { name: "Stop this run" })).toHaveCount(0);
  await accountant.getByRole("button", { name: "Ask for the answer" }).click();
  await expect(accountant.getByText("Finished", { exact: true })).toBeVisible();
  await expect(accountant.getByText(/Reference PC-1/)).toBeVisible();
  expect(asked).toHaveLength(2);
  expect(asked[0]).toEqual(asked[1]);
  expect(asked[0]).toMatchObject([{ number: "00 777-888", amount_minor: 8000 }]);
  await open(accountant, failedAt);
  await expect(accountant.getByText("Paid", { exact: true }).first()).toBeVisible();
  await other.close();

  await open(page, "/settings/paying");
  await own.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(own.getByRole("button", { name: "Connect Pretend payments" })).toBeVisible();
});

test("staff see nothing of paying", async ({ page }) => {
  await signInAs(page, "staff");
  await expect(page.getByRole("link", { name: "Payment runs" })).toHaveCount(0);
  for (const path of ["/paying", "/paying/details", "/paying/new", runAt]) {
    const response = await page.goto(path);
    const text = (await response?.text()) ?? "";
    expect(text, path).not.toContain(mill);
    expect(text, path).not.toContain("00 123-456");
    await expect(page.getByRole("heading", { level: 1, name: /^Payment run/ })).toHaveCount(0);
  }
  const file = await page.request.get(`${runAt}/file`);
  expect(file.status()).toBe(404);
  expect(await file.text()).toBe("");
});
