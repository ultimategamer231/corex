// What the business owns: put on the list, worth less each month, sold (FIN-55, FIN-109, FIN-110). Loans: a plan
// before saving, payments split into the loan and its interest, and taking one back (FIN-56).
import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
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

let run = "";
let van = "";
let address = "";
let loan = "";

const fits = async (page: Page, info: TestInfo, name: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, info, `finance-things-${name}-${width}`);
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
const iso = (d: Date) => d.toISOString().slice(0, 10);
const ago = (days: number) => iso(new Date(Date.now() - days * 86_400_000));
/** How many months are over between the month of a day and today: each has lost its part. */
function monthsOver(day: string): number {
  // The last day of a month counts already.
  const next = new Date(Date.now() + 86_400_000);
  const from = new Date(`${day}T00:00:00Z`);
  return (
    (next.getUTCFullYear() - from.getUTCFullYear()) * 12 + next.getUTCMonth() - from.getUTCMonth()
  );
}
const usd = (n: number) =>
  `US$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** The internet goes while somebody saves; what they typed stays. */
async function saveTwice(page: Page, form: Locator, button: string) {
  await page.context().setOffline(true);
  await form.getByRole("button", { name: button }).click();
  await expect(form.getByText(/^There is no internet, so this is not saved yet/)).toBeVisible();
  await page.context().setOffline(false);
  await form.getByRole("button", { name: button }).dblclick();
}

// Younger than any month another test closes.
const BOUGHT = ago(40);

test("what was bought waits to be put on the list", async ({ page }, info) => {
  run = Date.now().toString(36).toUpperCase();
  van = `Van ${run}`;
  await signInAs(page, "accountant");
  await open(page, "/transactions/new?type=expense");
  const money = page.getByRole("form", { name: "Write down money out" });
  await money.getByRole("textbox", { name: "Amount" }).fill("1200");
  await money.getByRole("combobox", { name: "Paid from" }).selectOption({
    label: "Bank account (USD)",
  });
  await money.getByRole("combobox", { name: "What it was for" }).selectOption({
    label: "Vehicles",
  });
  await money.getByLabel(/^Date/).fill(BOUGHT);
  await money.getByLabel(/^Note/).fill(van);
  await money.getByRole("button", { name: "Save US$1,200.00" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  await open(page, "/owned");
  await h1(page, "What you own");
  await fits(page, info, "waiting");
  await page.getByRole("link", { name: new RegExp(`^Put on the list ?: ${van}$`) }).click();
  await h1(page, "Put on the list");
  const form = page.getByRole("form", { name: "Put on the list" });
  await expect(form.getByLabel(/^What it cost/)).toHaveValue("1200.00");
  await form.getByLabel("Plate or serial number").fill(`P-${run}`);
  await form.getByLabel(/^How long will you use it/).fill("");
  await form.getByRole("button", { name: "Put on the list" }).click();
  await expect(form.getByText("Enter how long, for example 5")).toBeVisible();
  await form.getByLabel(/^How long will you use it/).fill("1");
  await expect(
    form.getByText(/^About US\$100\.00 each month counts as a cost, from/),
  ).toBeVisible();
  await fits(page, info, "form");
  await saveTwice(page, form, "Put on the list");

  await h1(page, van);
  address = new URL(page.url()).pathname;
  await expect(page.getByText("It is on the list.")).toBeVisible();
  const lost = monthsOver(BOUGHT) * 100;
  await expect(fact(page, "Lost so far")).toHaveText(usd(lost));
  await expect(page.getByLabel("Worth in your books").locator("p").first()).toHaveText(
    usd(1200 - lost),
  );
  await expect(page.getByRole("link", { name: "Counted" })).toHaveCount(lost / 100);
  await fits(page, info, "one");
  await page.getByRole("link", { name: "Counted" }).first().click();
  await expect(page.getByText("Loss of value").first()).toBeVisible();
});

test("a new plan counts for the months to come, and it is found again", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, address);
  await page.getByRole("button", { name: "Change", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^What is it/).fill(`${van} white`);
  await dialog.getByLabel("Months still to come").fill("24");
  await dialog.getByLabel(/^What it is worth after that/).fill("5000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("It is worth less than this already.")).toBeVisible();
  await dialog.getByLabel(/^What it is worth after that/).fill("0");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await h1(page, `${van} white`);
  await expect(fact(page, "Lost so far")).toHaveText(usd(monthsOver(BOUGHT) * 100));
  await open(page, `/owned?name=P-${run}`);
  await expect(page.getByRole("region", { name: "What you own" }).getByRole("row")).toHaveCount(2);
});

test("it is sold, and leaves the books (FIN-110)", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, address);
  await page.getByRole("link", { name: "Sold or gone" }).click();
  await h1(page, `${van} white is sold or gone`);
  const form = page.getByRole("form", { name: "Sold or gone" });
  await form.getByLabel(/^What happened\?/).selectOption({
    label: "It is broken, stolen or given away",
  });
  await form.getByRole("button", { name: "Take it out of the books" }).click();
  await expect(form.getByText("Write down what happened")).toBeVisible();
  await form.getByLabel(/^What happened\?/).selectOption({ label: "It was sold" });
  await form.getByLabel(/^Paid into/).selectOption({ label: "Cash box (USD)" });
  await form.getByRole("textbox", { name: "What it brought" }).fill("1000");
  await fits(page, info, "leave");
  await saveTwice(page, form, "Take it out of the books");
  await expect(page.getByText("It is out of the books.")).toBeVisible();
  await expect(page.getByText("Sold", { exact: true })).toBeVisible();
  await expect(fact(page, "The sale brought")).toHaveText("US$1,000.00");
  await expect(page.getByLabel("Worth in your books").locator("p").first()).toHaveText("US$0.00");
  await expect(page.getByRole("link", { name: "Sold or gone" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open the money of the sale" }).click();
  await expect(page.getByText("Vehicles and equipment sold")).toBeVisible();
  await open(page, `/owned?name=P-${run}`);
  await expect(page.getByText("Nothing fits what you chose.")).toBeVisible();
});

test("a loan shows its plan before it is saved (FIN-56)", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, "/loans/new");
  const form = page.getByRole("form", { name: "New loan" });
  await form.getByLabel(/^Name of the loan/).fill(`Bank ${run}`);
  await form.getByLabel("Who lent it?").selectOption({ label: "Someone new" });
  await form.getByLabel(/^Name of the lender/).fill(`Lender ${run}`);
  await form.getByLabel(/^It came into/).selectOption({ label: "Bank account (USD)" });
  await form.getByRole("textbox", { name: "How much?" }).fill("1200");
  await form.getByLabel(/^On which day/).fill(ago(30));
  await form.getByLabel(/^How is it paid back/).selectOption({
    label: "The same part of the loan each time, and interest on what is left",
  });
  await form.getByLabel(/^Interest for a year/).fill("12");
  await form.getByLabel(/^How many payments/).fill("4");
  await form.getByLabel(/^First payment on/).fill(ago(2));
  const plan = page.getByRole("region", { name: "The plan" });
  await expect(page.getByText(/^4 payments, the last one on/)).toBeVisible();
  await expect(page.getByText("US$30.00 interest altogether")).toBeVisible();
  await expect(plan.getByRole("row")).toHaveCount(5);
  await fits(page, info, "loan-form");
  await saveTwice(page, form, "Save the loan");
  await expect(page.getByText("The loan is saved.")).toBeVisible();
  loan = new URL(page.url()).pathname;
  await expect(page.getByText("Payment is late").first()).toBeVisible();
  await expect(page.getByLabel("Still open").locator("p").first()).toHaveText("US$1,200.00");
  await fits(page, info, "loan");
});

test("a payment is split, and can be taken back", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, loan);
  await page.getByRole("link", { name: "Pay", exact: true }).click();
  await h1(page, `Pay Bank ${run}`);
  const form = page.getByRole("form", { name: "Pay" });
  await expect(form.getByRole("textbox", { name: "How much did you pay?" })).toHaveValue("312.00");
  await expect(form.getByLabel(/^Of that interest/)).toHaveValue("12.00");
  await form.getByLabel(/^Paid from/).selectOption({ label: "Bank account (USD)" });
  await form.getByRole("textbox", { name: "How much did you pay?" }).fill("612");
  await expect(
    form.getByText("US$600.00 of the loan and US$12.00 interest. US$600.00 stays open."),
  ).toBeVisible();
  await form.getByLabel(/^You pay more than planned/).selectOption({
    label: "The number of payments stays, and each one gets smaller",
  });
  await fits(page, info, "pay");
  await saveTwice(page, form, "Save the payment");
  await expect(page.getByText("The payment is saved.")).toBeVisible();
  const open_ = page.getByLabel("Still open").locator("p").first();
  await expect(open_).toHaveText("US$600.00");
  await expect(fact(page, "Interest paid so far")).toHaveText("US$12.00");
  const rest = page.getByRole("region", { name: "Still to pay" }).getByRole("row");
  await expect(rest).toHaveCount(4);
  await expect(rest.nth(1)).toContainText("US$206.00");
  await fits(page, info, "paid");

  // The entry in the money list leads back to the loan, and is taken back there.
  await page.getByRole("region", { name: "What was paid" }).getByRole("link").first().click();
  await expect(page.getByText("Loan and interest")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open the loan" }).click();
  await h1(page, `Bank ${run}`);
  await page.getByRole("button", { name: /^Take back ?: payment of/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("The bank sent it back");
  await dialog.getByRole("button", { name: "Take back", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(open_).toHaveText("US$1,200.00");
  await expect(rest.nth(1)).toContainText("US$312.00");
});

test("a plan is changed, and the rest is not asked back", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, loan);
  await page.getByRole("link", { name: "Change the plan" }).click();
  const form = page.getByRole("form", { name: "Change the plan" });
  await form.getByLabel(/^How many payments/).fill("12");
  await form.getByLabel(/^How often/).selectOption({ label: "Every week" });
  await expect(page.getByText(/^12 payments, the last one on/)).toBeVisible();
  // Ten rows at a time, also here.
  await expect(page.getByRole("region", { name: "The plan" }).getByRole("row")).toHaveCount(11);
  await form.getByRole("button", { name: "Save the new plan" }).click();
  await expect(page.getByText("The new plan is saved.")).toBeVisible();

  await page.getByRole("button", { name: "Does not have to be paid back" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Why/).fill("The lender gave it up");
  await dialog.getByRole("button", { name: "Does not have to be paid back" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Not asked back", { exact: true })).toBeVisible();
  await confirm(
    page,
    "It has to be paid back",
    "It has to be paid back",
    "They changed their mind",
  );
  await expect(page.getByLabel("Still open").locator("p").first()).toHaveText("US$1,200.00");
  // Nothing is left behind for the other tests.
  await confirm(page, "Take the loan back", "Take the loan back", "Only a test");
  await expect(page.getByText("Taken back", { exact: true })).toBeVisible();
});

test("both have a report that is the balance sheet, also for Excel", async ({ page }, info) => {
  await signInAs(page, "owner");
  for (const [path, heading] of [
    ["/reports/things", "What the business owns"],
    ["/reports/loans", "Loans"],
  ] as const) {
    await open(page, path);
    await h1(page, heading);
    await fits(page, info, path.slice(9));
  }
  await open(page, "/owned");
  await h1(page, "What you own");
  await open(page, "/loans");
  await h1(page, "Loans");
  await fits(page, info, "loans");
});

test("staff have neither", async ({ page }) => {
  await signInAs(page, "staff");
  for (const path of ["/owned", "/loans", address, loan]) {
    await page.goto(path);
    await expect(page.getByText(van)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: /own|Loans|Bank/ })).toHaveCount(0);
  }
});
