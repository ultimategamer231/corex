// Bills, what repeats, and reminders (docs/finance-plan.md, block F6): from the bill of a supplier
// over its payment to credit, and from a late invoice to the email that asks for the money.
import { createServer, type Server } from "node:http";
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, signInAs, withoutTax } from "./helpers";

test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
// A second try starts with new names, so nothing of the first one is in the way.
const run = Date.now().toString(36).toUpperCase();
const SUPPLIER = `Cement House ${run}`;
let bill = "";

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
const line = (page: Page, label: string, n = 1) => page.getByLabel(`${label}, line ${n}`);
const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

async function writeBill(
  page: Page,
  b: { supplier: string; isNew?: boolean; number?: string; item: string; price: string },
) {
  await open(page, "/bills/new");
  const form = page.getByRole("form", { name: "New bill" });
  await form
    .getByRole("combobox", { name: "Supplier" })
    .selectOption({ label: b.isNew ? "Someone new" : b.supplier });
  if (b.isNew) await form.getByLabel("Name of the new supplier").fill(b.supplier);
  if (b.number) await form.getByLabel("Number on the bill").fill(b.number);
  await line(page, "Item").fill(b.item);
  await line(page, "Price").fill(b.price);
  await line(page, "Counts as").selectOption({ label: "Cost of goods sold" });
  await withoutTax(page);
  return form;
}

test("a bill with its photo is saved, and the same one is refused (FIN-24)", async ({
  page,
}, testInfo) => {
  await signInAs(page, "accountant");
  const form = await writeBill(page, {
    supplier: SUPPLIER,
    isNew: true,
    number: `A-${run}`,
    item: "Cement, 50 kg bag",
    price: "11.50",
  });
  await line(page, "Quantity").fill("20");
  await form
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
  await expect(form.locator("dl")).toContainText("US$230.00");
  await fits(page, [testInfo, "finance-bill-form"]);
  await form.getByRole("button", { name: "Save the bill" }).dblclick();
  await h1(page, `Bill A-${run}`);
  await expect(page.getByText("The bill is saved.")).toBeVisible();
  await expect(page.getByText("To pay", { exact: true }).first()).toBeVisible();
  bill = new URL(page.url()).pathname;
  await fits(page, [testInfo, "finance-bill"]);

  // The same number written in another way, and then no number but the same amount.
  const again = await writeBill(page, {
    supplier: SUPPLIER,
    number: `a ${run}`,
    item: "Cement",
    price: "230",
  });
  await again.getByRole("button", { name: "Save the bill" }).click();
  await expect(page.getByText("This bill is already here.").first()).toBeVisible();
  await writeBill(page, { supplier: SUPPLIER, item: "Cement", price: "230" });
  await page.getByRole("button", { name: "Save the bill" }).click();
  await expect(page.getByText("Is this the same bill?")).toBeVisible();
  await fits(page);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await h1(page, "Bills");
  await open(page, "/bills");
  await expect(page.getByRole("row", { name: new RegExp(SUPPLIER) })).toHaveCount(1);
  await fits(page, [testInfo, "finance-bills"]);
});

test("a supplier is paid in part, once, also when the internet goes away", async ({
  page,
  context,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, bill);
  await page.getByRole("link", { name: "Pay", exact: true }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Pay a supplier" });
  const amount = form.getByRole("textbox", { name: "How much you paid" });
  await expect(amount).toHaveValue("230.00");
  await amount.fill("100");
  await form.getByLabel("Paid from").selectOption({ label: "Bank account (USD)" });
  // The account says how it was paid.
  await expect(form.getByLabel("How it was paid")).toHaveValue("bank");
  await fits(page, [testInfo, "finance-pay-supplier"]);
  await context.setOffline(true);
  await form.getByRole("button", { name: "Save the payment" }).click();
  await expect(form.getByText(/^There is no internet, so this is not saved yet/)).toBeVisible();
  await expect(amount).toHaveValue("100");
  await context.setOffline(false);
  await form.getByRole("button", { name: "Save the payment" }).dblclick();
  await expect(page.getByText(/written down/).first()).toBeVisible();
  await open(page, bill);
  await expect(page.getByText("Part paid", { exact: true }).first()).toBeVisible();
  const money = page.getByRole("region", { name: "Money" });
  await expect(money).toContainText("US$130.00");
  await expect(money.getByRole("link", { name: /^Payment \d+$/ })).toHaveCount(1);
  await money.getByRole("link", { name: /^Payment \d+$/ }).click();
  await h1(page, /^Payment \d+$/);
  await fits(page, [testInfo, "finance-supplier-payment"]);
});

test("goods go back, and the rest becomes credit with the supplier", async ({ page }, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, bill);
  await page.getByRole("link", { name: "Credit from the supplier" }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form");
  await form.getByRole("radio", { name: "Only some of it" }).check();
  await form.getByLabel(/^How many went back/).fill("15");
  await form.getByLabel("Why?").fill("The bags were wet");
  await fits(page, [testInfo, "finance-supplier-credit"]);
  await form.getByRole("button", { name: "Save the credit" }).click();
  // 172.50 comes off: 130.00 was still open, and 42.50 was paid already.
  await expect(page.getByText("The credit is written down.")).toBeVisible();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: SUPPLIER }).click();
  await h1(page, SUPPLIER);
  await expect(page.getByText("US$42.50", { exact: true }).first()).toBeVisible();
  await fits(page, [testInfo, "finance-supplier"]);
  await page.getByRole("link", { name: "Money came back" }).click();
  await page.waitForLoadState("networkidle");
  const back = page.getByRole("form", { name: "Money back from a supplier" });
  await back.getByRole("textbox", { name: "How much you got back" }).fill("42.50");
  await back.getByLabel("Paid into").selectOption({ label: "Bank account (USD)" });
  await back.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("The money you got back is written down.")).toBeVisible();
});

test("a bill comes back every month until it is paused", async ({ page }, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, bill);
  await page.getByRole("link", { name: "Repeat it" }).click();
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "New repeating bill" });
  await expect(line(page, "Item")).toHaveValue("Cement, 50 kg bag");
  await form
    .getByLabel("What happens on that day")
    .selectOption({ label: "It is saved in the books" });
  // From today on, so the first one is made as soon as the office opens its first page.
  await form.getByLabel("Day of the first one").fill(new Date().toISOString().slice(0, 10));
  await fits(page, [testInfo, "finance-repeating-form"]);
  await form.getByRole("button", { name: "Save" }).click();
  await h1(page, SUPPLIER);
  const repeating = page.url();
  await open(page, "/");
  await open(page, repeating);
  await expect(page.getByRole("region", { name: "What it made" }).getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
  await open(page, "/bills/repeating");
  await expect(page.getByRole("row", { name: new RegExp(SUPPLIER) })).toContainText("Paused");
  await fits(page, [testInfo, "finance-repeating"]);
});

test("staff write bills only when the Owner lets them, and never pay", async ({
  browser,
}, testInfo) => {
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();
  const [owner, staff] = await Promise.all([visitor(), visitor()]);
  await Promise.all([signInAs(owner, "owner"), signInAs(staff, "staff")]);
  await open(owner, "/settings/selling");
  const row = owner.getByRole("row", { name: /Fatu Kamara/ });
  // From a first try.
  const stop = row.getByRole("button", { name: /Bills/ }).filter({ hasText: "Stop" });
  if (await stop.isVisible()) {
    await stop.click();
    await expect(stop).toBeHidden();
  }
  for (const path of ["/bills", "/bills/new", "/bills/pay", bill]) {
    await open(staff, path);
    await expect(staff.getByRole("form")).toHaveCount(0);
    await expect(staff.getByText(SUPPLIER)).toHaveCount(0);
  }
  await row.getByRole("button", { name: /Bills/ }).click();
  await expect(stop).toBeVisible();
  const form = await writeBill(staff, {
    supplier: SUPPLIER,
    number: `S-${run}`,
    item: "Nails",
    price: "8",
  });
  await form.getByRole("button", { name: "Save the bill" }).click();
  await h1(staff, `Bill S-${run}`);
  for (const name of ["Pay", "Credit from the supplier", "Cancel the bill", "Repeat it"])
    await expect(staff.getByText(name, { exact: true })).toHaveCount(0);
  for (const path of [`/bills/pay`, `${bill}/credit`, "/bills/repeating"]) {
    await open(staff, path);
    await expect(staff.getByRole("form")).toHaveCount(0);
  }
  await stop.click();
  await expect(stop).toBeHidden();
  await Promise.all([owner.context().close(), staff.context().close()]);
});

test.describe("emails", () => {
  type Mail = { to: string[]; subject: string; text: string; attachments: { filename: string }[] };
  const mails: (Mail & { key: string })[] = [];
  let status = 200;
  let server: Server;

  test.beforeAll(async () => {
    server = createServer((request, response) => {
      const parts: Buffer[] = [];
      request.on("data", (part: Buffer) => parts.push(part));
      request.on("end", () => {
        const mail = JSON.parse(Buffer.concat(parts).toString()) as Mail;
        if (status === 200)
          mails.push({ ...mail, key: String(request.headers["idempotency-key"]) });
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end("{}");
      });
    });
    await new Promise<void>((ready) => server.listen(4795, "127.0.0.1", ready));
  });
  test.afterAll(async () => {
    await new Promise((done) => server.close(done));
  });

  test("a late customer is reminded with one press, and a wrong address can be corrected", async ({
    page,
  }, testInfo) => {
    await signInAs(page, "accountant");
    await open(page, "/invoices/reminders");
    const row = page
      .getByRole("region", { name: "Reminders" })
      .getByRole("row", { name: /Sinkor Bakery/ });
    // A second try starts after the first one wrote already.
    if (testInfo.retry === 0) await expect(row).toContainText("US$127.50");
    await fits(page, [testInfo, "finance-reminders"]);
    if (testInfo.retry === 0) await row.getByRole("button", { name: "Remind" }).click();
    else {
      await open(page, "/invoices?status=overdue");
      await page.getByRole("link", { name: /^INV-/ }).last().click();
      await page.getByRole("button", { name: "Remind" }).click();
    }
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Their email")).toHaveValue("bakery@example.com");
    await expect(dialog.getByLabel("Your words")).toHaveValue(/US\$127\.50/);
    await fits(page, [testInfo, "finance-remind"]);
    status = 422;
    await dialog.getByRole("button", { name: "Send the email" }).click();
    await expect(dialog.getByText(/The email address does not work/)).toBeVisible();
    await page.keyboard.press("Escape");
    status = 200;
    await open(page, "/invoices/reminders");
    const sent = page.getByRole("region", { name: "What was sent" });
    await sent.getByRole("button", { name: "Send again" }).first().click();
    await page.getByRole("dialog").getByLabel("Their email").fill("office@example.com");
    await page.getByRole("dialog").getByRole("button", { name: "Send the email" }).dblclick();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(sent.getByText("office@example.com").first()).toBeVisible();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ["office@example.com"] });
    expect(mails[0]?.text).toMatch(/\/d\/[\w-]{20,}/);
    expect(mails[0]?.attachments[0]?.filename).toMatch(/\.pdf$/);
  });

  test("the daily job needs its secret, and twice a day it sends nothing twice", async ({
    request,
  }) => {
    expect((await request.get("/api/daily")).status()).toBe(401);
    const wrong = { Authorization: "Bearer something-else-of-that-size" };
    expect((await request.get("/api/daily", { headers: wrong })).status()).toBe(401);
    const right = { Authorization: "Bearer only-for-the-browser-tests" };
    for (let i = 0; i < 2; i++) {
      const answer = await request.get("/api/daily", { headers: right });
      expect(answer.status()).toBe(200);
      expect(await answer.json()).toMatchObject({ ok: true });
    }
    expect(new Set(mails.map((m) => m.key)).size).toBe(mails.length);
  });
});
