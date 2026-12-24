// Money (docs/clinic-plan.md, H3): ordered in the visit, paid in two ways on one receipt
// (CLN-33), done or not (CLN-20), a refund that another person approves (CLN-30), a
// discount from the Admin (CLN-32) and a product sale.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const suffix = Date.now().toString(36);
const last = `Money${suffix}`;
const patient = `Prince ${last}`;
const code = suffix.toUpperCase().slice(-6);
const service = `X-ray ${suffix}`;
const product = `Back belt ${suffix}`;
let visitUrl = "";
let billUrl = "";

async function as(page: Page, role: Parameters<typeof signInAs>[1]) {
  await page.context().clearCookies();
  await signInAs(page, role);
}
const services = (page: Page) => page.getByRole("region", { name: "Services" });
const balance = (page: Page) => page.getByRole("row", { name: /^Balance due/ });

async function fits(page: Page) {
  for (const width of [390, 1440]) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

/** Orders the X-ray in the open visit. */
async function order(page: Page) {
  const form = page.getByRole("form", { name: "Order a service" });
  const select = form.getByRole("combobox", { name: "Order a service" });
  const label = (await select.getByRole("option").allTextContents()).find((t) =>
    t.startsWith(service),
  );
  await select.selectOption({ label: label ?? "" });
  await form.getByRole("button", { name: "Add" }).click();
  await expect(form.getByText("Added. The cashier can take the money.")).toBeVisible();
}

test("the Admin adds a service and a product to the price list", async ({ page }) => {
  await signInAs(page, "admin");
  for (const [name, kind, price] of [
    [service, "service", "15"],
    [product, "product", "12"],
  ] as const) {
    await open(page, "/settings?tab=prices");
    const form = page.getByRole("form", { name: "Add a service" });
    await form.getByRole("textbox", { name: "Name" }).fill(name);
    await form
      .getByRole("textbox", { name: "Code" })
      .fill(`${kind === "service" ? "X" : "P"}${code}`);
    await form.getByRole("combobox", { name: "Kind" }).selectOption(kind);
    await form.getByRole("textbox", { name: "Price" }).fill(price);
    await form.getByRole("button", { name: "Add to the price list" }).click();
    await expect(form.getByText(`${name} added to the price list.`)).toBeVisible();
  }
});

test("the Doctor orders, and sees what is paid and not done", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Prince");
  await form.getByRole("textbox", { name: "Last name" }).fill(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("male");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(/Patient registered as PT-/)).toBeVisible();
  await page.getByRole("link", { name: "Add to queue" }).click();
  await page.getByRole("button", { name: `Add ${patient} to the queue` }).click();
  await expect(page.getByRole("heading", { name: `Send ${patient} to a doctor` })).toBeVisible();

  await as(page, "clinician");
  await open(page, "/my-patients");
  await page
    .getByRole("form", { name: `Take ${patient}` })
    .getByRole("button")
    .click();
  await page
    .getByRole("form", { name: `Start visit for ${patient}` })
    .getByRole("button")
    .click();
  await expect(page.getByRole("heading", { level: 1, name: `Visit: ${patient}` })).toBeVisible();
  visitUrl = new URL(page.url()).pathname;
  await page.waitForLoadState("networkidle");
  await order(page);
  await order(page);
  await expect(services(page).getByText("To pay")).toHaveCount(2);
  await fits(page);
});

test("the Cashier takes cash and mobile money on one receipt", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, "/billing");
  await page
    .getByRole("region", { name: "Waiting to pay" })
    .getByRole("listitem")
    .filter({ hasText: patient })
    .getByRole("link", { name: /Make the bill/ })
    .click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Make the bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. \d+$/ })).toBeVisible();
  billUrl = new URL(page.url()).pathname;
  await page.waitForLoadState("networkidle");

  const pay = page.getByRole("form", { name: "Record a payment" });
  await pay.getByRole("textbox", { name: "Amount (USD)" }).fill("20");
  await pay.getByRole("button", { name: "Add another way to pay" }).click();
  // The second way starts with what is left.
  await expect(pay.getByRole("textbox", { name: "Amount (USD)" }).nth(1)).toHaveValue("10.00");
  await pay.getByRole("textbox", { name: "Mobile money reference" }).fill("OM-48213340");
  await fits(page);
  await pay.getByRole("button", { name: "Take the payment" }).click();
  await expect(page.getByText(/Payment recorded\. Receipt RCT-\d{6} is ready\./)).toBeVisible();
  await expect(balance(page)).toContainText("US$0.00");
  const receipts = await page
    .getByRole("region", { name: "Payments" })
    .getByRole("link", { name: /^RCT-/ })
    .allTextContents();
  expect(receipts).toHaveLength(2);
  expect(new Set(receipts).size).toBe(1);
  const href = await page.getByRole("link", { name: /Print the receipt/ }).getAttribute("href");
  const pdf = await page.request.get(href ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});

test("the Nurse does one, and the Cashier asks for the money of the other", async ({ page }) => {
  await signInAs(page, "nurse");
  await open(page, visitUrl);
  await expect(services(page).getByText("Paid, not done")).toHaveCount(2);
  await services(page)
    .getByRole("button", { name: /Mark as done/ })
    .first()
    .click();
  await expect(services(page).getByText("Done", { exact: true })).toBeVisible();

  await as(page, "clinician");
  await open(page, visitUrl);
  await expect(page.getByRole("note").filter({ hasText: "Paid and not done yet" })).toBeVisible();

  await as(page, "cashier");
  await open(page, billUrl);
  const form = page.getByRole("form", { name: "Ask to give money back" });
  // What was not done comes first, and the other one says that it was done.
  const what = form.getByRole("combobox", { name: "What was not given" });
  await expect(what.getByRole("option", { name: /marked as done/ })).toHaveCount(1);
  await what.selectOption({ index: 1 });
  await expect(form.getByRole("textbox", { name: "Amount (USD)" })).toHaveValue("15.00");
  await expect(form.getByText("The patient gets US$15.00 back.")).toBeVisible();
  await form.getByRole("textbox", { name: "Reason" }).fill("The machine is broken");
  await form.getByRole("button", { name: "Ask the Admin" }).click();
  await expect(page.getByRole("region", { name: "Waiting for the Admin" })).toContainText(
    "The machine is broken",
  );
  await fits(page);
  // Asked is not approved: the cashier sees it, without a way to answer.
  await open(page, "/refunds");
  await page.getByRole("link", { name: new RegExp(patient) }).click();
  await expect(page.getByRole("region", { name: new RegExp(patient) })).toContainText(
    "Waiting for the Admin",
  );
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

test("the Admin approves, and the bill and the cash report follow", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/refunds");
  await page.getByRole("link", { name: new RegExp(patient) }).click();
  const detail = page.getByRole("region", { name: new RegExp(patient) });
  await expect(detail).toContainText("US$15.00");
  await expect(detail).toContainText("Was it done?No");
  await page.waitForLoadState("networkidle");
  await fits(page);
  await confirm(page, "Approve", "Approve");
  await open(page, "/refunds?tab=approved");
  await expect(page.getByRole("row", { name: new RegExp(patient) })).toBeVisible();

  await open(page, billUrl);
  await expect(page.getByRole("row", { name: /^Not given: / })).toContainText("-US$15.00");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("US$15.00");
  await expect(balance(page)).toContainText("US$0.00");
  await open(page, "/reports");
  await expect(page.getByRole("row", { name: new RegExp(`Refund .*${last}`) })).toContainText(
    "-US$15.00",
  );
  await open(page, "/reports?report=refunds");
  await expect(page.getByRole("row", { name: new RegExp(last) })).toContainText("US$15.00");
  await expectNoHorizontalOverflow(page);
});

test("a product sale, with a discount from the Admin", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, `/products?q=${last}`);
  await page.getByRole("link", { name: `Choose ${patient}` }).click();
  const form = page.getByRole("form", { name: "Sell products" });
  await expect(form).toBeVisible();
  await page.waitForLoadState("networkidle");
  const select = form.getByRole("combobox", { name: "Product" });
  const label = (await select.getByRole("option").allTextContents()).find((t) =>
    t.startsWith(product),
  );
  await select.selectOption({ label: label ?? "" });
  await form.getByRole("spinbutton", { name: "Quantity" }).fill("2");
  await expect(form.getByText("US$24.00")).toBeVisible();
  await fits(page);
  await form.getByRole("button", { name: "Make the bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Bill No\. \d+$/ })).toBeVisible();
  const sale = new URL(page.url()).pathname;
  await expect(page.getByRole("form", { name: "Give a discount" })).toHaveCount(0);

  await as(page, "admin");
  await open(page, sale);
  await expect(page.getByRole("form", { name: "Record a payment" })).toHaveCount(0);
  const discount = page.getByRole("form", { name: "Give a discount" });
  await discount.getByRole("textbox", { name: "Discount (USD)" }).fill("4");
  await discount.getByRole("textbox", { name: "Reason" }).fill("Staff family");
  await discount.getByRole("button", { name: "Give the discount" }).click();
  await expect(page.getByRole("row", { name: /^Discount/ })).toContainText("-US$4.00");
  await expect(balance(page)).toContainText("US$20.00");

  await as(page, "cashier");
  await open(page, sale);
  await page.getByRole("button", { name: "Take the payment" }).click();
  await expect(balance(page)).toContainText("US$0.00");
  await open(page, "/products");
  await page.getByRole("button", { name: new RegExp(`^Mark as given .*${last}`) }).click();
  await expect(page.getByRole("row", { name: new RegExp(last) })).toContainText("Given");
  await expect(
    page.getByRole("button", { name: new RegExp(`^Mark as given .*${last}`) }),
  ).toHaveCount(0);
});

test("a payment typed by mistake is cancelled only by the Admin", async ({ page }) => {
  await signInAs(page, "cashier");
  await open(page, billUrl);
  await page
    .getByRole("region", { name: "Payments" })
    .getByRole("button", { name: "Typed by mistake" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What happened").fill("Wrong patient");
  await dialog.getByRole("button", { name: "Ask the Admin" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Waiting for the Admin" })).toContainText(
    "Wrong patient",
  );
  await as(page, "admin");
  await open(page, "/refunds");
  await page.getByRole("link", { name: new RegExp(patient) }).click();
  const detail = page.getByRole("region", { name: new RegExp(patient) });
  await expect(detail).toContainText("Payment typed by mistake");
  await page.waitForLoadState("networkidle");
  await detail.getByRole("button", { name: "Refuse" }).click();
  const refuse = page.getByRole("dialog");
  await refuse.getByLabel("Why not").fill("The receipt is right");
  await refuse.getByRole("button", { name: "Refuse" }).click();
  await expect(refuse).toBeHidden();
  await open(page, "/refunds?tab=refused");
  await expect(page.getByRole("row", { name: new RegExp(patient) })).toBeVisible();
});
