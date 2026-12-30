// A bank account from its first statement to the finished month: the columns of the file, what each line
// is, a rule, the report, a connected (pretend) bank, and counting a cash box (FIN-27, FIN-28, FIN-62,
// FIN-71). Everything happens on accounts of its own, so a second try starts clean.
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
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const KEY = "only-the-pretend-bank-knows-it";
let run = "";
let bank = "";
let cash = "";
/** The page of the bank account, and of the cash box. */
let bankAt = "";
let cashAt = "";
let server: Server;

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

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

async function addAccount(page: Page, name: string, kind: string, amount: string) {
  await open(page, "/accounts/new");
  const form = page.getByRole("form", { name: "Add an account" });
  await form.getByRole("textbox", { name: "Name" }).fill(name);
  await form.getByLabel("Kind").selectOption({ label: kind });
  await form.getByLabel("How much is in it").fill(amount);
  await form.getByRole("textbox", { name: "First day", exact: true }).fill(ago(40));
  await form.getByRole("button", { name: /^(Save|Add)/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cash and bank" })).toBeVisible();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function write(
  page: Page,
  kind: "income" | "expense",
  amount: string,
  day: string,
  note = "",
) {
  await open(page, `/transactions/new?type=${kind}`);
  const form = page.getByRole("form", {
    name: kind === "income" ? "Write down money in" : "Write down money out",
  });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill(amount);
  await form
    .getByRole("combobox", { name: kind === "income" ? "Paid into" : "Paid from", exact: true })
    .selectOption({ label: `${bank} (USD)` });
  await form
    .getByRole("combobox", { name: "What it was for", exact: true })
    .selectOption({ index: 1 });
  await form.getByLabel("Date").fill(day);
  await form.getByLabel(/^Note/).fill(note);
  const tax = form.getByLabel("Tax in it");
  if (await tax.isVisible()) await tax.selectOption({ index: 0 });
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
}

const line = (page: Page, text: string) => page.getByRole("row", { name: new RegExp(text) });
const statement = () => {
  const day = (days: number) => ago(days).split("-").reverse().join("/");
  return [
    "When;Story;Went;Came;Left",
    `${day(30)};TRF FROM SINKOR ${run};;250.00;1,250.00`,
    `${day(28)};CHQ 77 ${run};40.00;;1,210.00`,
    `${day(20)};MAINT FEE ${run};12.50;;1,197.50`,
    `${day(18)};TRF SHORT ${run};;90.00;1,287.50`,
    `${day(15)};WRONG CREDIT ${run};;30.00;1,317.50`,
  ].join("\r\n");
};
const chooseFile = (page: Page) =>
  page
    .getByLabel("Choose the file")
    .setInputFiles({ name: "march.csv", mimeType: "text/csv", buffer: Buffer.from(statement()) });

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const known = request.headers.authorization === `Bearer ${KEY}`;
    response.writeHead(known ? 200 : 401, { "Content-Type": "application/json" });
    const lines = [{ id: `${run}-1`, day: ago(5), amount: -1250, text: `MAINT FEE ${run} AGAIN` }];
    response.end(JSON.stringify(known ? { opening: null, lines } : { said: KEY }));
  });
  await new Promise<void>((ready) => server.listen(4796, "127.0.0.1", ready));
});
test.afterAll(() => new Promise<void>((done) => server.close(() => done())));

test("the statement of a bank is read, and the same file again brings nothing", async ({
  page,
}, info) => {
  run = Date.now().toString(36).toUpperCase();
  bank = `Bank ${run}`;
  cash = `Box ${run}`;
  await signInAs(page, "accountant");
  bankAt = await addAccount(page, bank, "Bank", "1000");
  await write(page, "income", "250", ago(30));
  await write(page, "expense", "40", ago(29));
  await write(page, "income", "95", ago(18), `Rice, short ${run}`);

  await open(page, `${bankAt}/match`);
  await expect(page.getByText("Bring in the first statement of this account")).toBeVisible();
  await page.getByRole("link", { name: "Bring in a statement" }).click();
  await chooseFile(page);
  // Corex does not know these headings, so it asks.
  await expect(page.getByText(/^Choose which column is the date/)).toBeVisible();
  for (const [head, role] of [
    ["When", "Date"],
    ["Story", "What it was for"],
    ["Went", "Money out"],
    ["Came", "Money in"],
    ["Left", "Balance"],
  ] as const) {
    await page.getByLabel(head, { exact: true }).selectOption({ label: role });
    await expect(page.getByText("Reading", { exact: true })).toBeHidden();
  }
  await expect(page.getByText("5 lines were found").first()).toBeVisible();
  await expect(page.getByText("US$1,317.50")).toBeVisible();
  await fits(page, info, "finance-bank-upload");
  await page.getByRole("button", { name: "Bring these lines in" }).click();
  await expect(page.getByText("5 new lines.")).toBeVisible();
  await expect(
    page
      .getByRole("tab", { name: "To match (5)" })
      .or(page.getByRole("link", { name: "To match (5)" })),
  ).toBeVisible();

  // The same file again: the columns are remembered, and no line comes twice.
  await page.getByRole("link", { name: "Bring in a statement" }).click();
  await chooseFile(page);
  await expect(page.getByText("5 lines were found").first()).toBeVisible();
  await page.getByRole("button", { name: "Bring these lines in" }).click();
  await expect(page.getByText("Nothing new in this file. 5 were here already.")).toBeVisible();
});

test("each line finds its place, and the month is finished", async ({ page, context }, info) => {
  await signInAs(page, "accountant");
  await open(page, `${bankAt}/match`);
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeDisabled();
  await fits(page, info, "finance-bank-match");

  // Without internet nothing is lost, and the page says so.
  await context.setOffline(true);
  await page.getByRole("button", { name: /^Match all 2 sure ones/ }).click();
  await expect(page.getByText("There is no internet, so this is not saved yet")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: /^Match all 2 sure ones/ }).click();
  await expect(line(page, "CHQ 77")).toBeHidden();

  // A charge the books do not have, and the rule for the next one.
  await line(page, "MAINT FEE").getByRole("link").click();
  await page.getByRole("radio", { name: /^It is not in the books yet/ }).check();
  const enter = page.getByRole("form", { name: "It is not in the books yet" });
  await enter.getByLabel("Category").selectOption({ label: "Bank and mobile money fees" });
  await enter.getByLabel("Do the same for this text from now on").check();
  await enter.getByLabel(/^Words in the text/).fill("MAINT FEE");
  await fits(page, info, "finance-bank-line");
  await enter.getByRole("button", { name: "Enter and match" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${bank} and the bank` })).toBeVisible();
  await expect(line(page, "MAINT FEE")).toBeHidden();

  // 90 came for the 95 in the books.
  await expect(line(page, "TRF SHORT")).toContainText("In the books it is US$95.00");
  await line(page, "TRF SHORT").getByRole("link").click();
  await expect(page.getByText("That is US$5.00 more than at the bank.")).toBeVisible();
  await page
    .getByLabel("What the difference is")
    .selectOption({ label: "Bank and mobile money fees" });
  await page.getByRole("button", { name: "Match, and enter the difference" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${bank} and the bank` })).toBeVisible();

  // A mistake of the bank.
  await line(page, "WRONG CREDIT").getByRole("link").click();
  await page.getByRole("radio", { name: /^It never comes into the books/ }).check();
  await page.getByLabel("Why").fill("The bank takes it back");
  await page.getByRole("button", { name: "Leave it out" }).click();
  await expect(page.getByText("Every line of the statement is matched.")).toBeVisible();
  await expect(line(page, "WRONG CREDIT")).toContainText("The bank takes it back");

  // The day and the balance stand there already. A wrong balance is refused.
  const finish = page.getByRole("form", { name: "Finish a month" });
  const balance = finish.getByLabel(/^Balance of the bank/);
  await expect(balance).toHaveValue("1317.50");
  await balance.fill("1300");
  await finish.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByText(/The lines of the statement make US\$1,317\.50/)).toBeVisible();
  await balance.fill("1317.50");
  await finish.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByText("The matching is finished.")).toBeVisible();
  await expect(page.getByRole("row", { name: /^Balance of the bank/ })).toContainText("1,317.50");
  await expect(line(page, "WRONG CREDIT")).toContainText("-30.00");
  await expect(page.getByRole("row", { name: /^Balance in the books/ })).toContainText("1,287.50");
  await fits(page, info, "finance-bank-report");
  for (const format of ["pdf", "xlsx"]) {
    const file = await page.request.get(`${new URL(page.url()).pathname}/export?format=${format}`);
    expect(file.status()).toBe(200);
    expect((await file.body()).length).toBeGreaterThan(2000);
  }
});

test("a finished report stays as it is, until it is taken back with a reason", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, `${bankAt}/match?show=matched`);
  await expect(page.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await open(page, `${bankAt}/match?show=reports`);
  await page.getByRole("table").getByRole("link").first().click();
  await confirm(page, "Take it back", "Take it back", "A bill was missing");
  await expect(page.getByText("Taken back", { exact: true })).toBeVisible();
  await expect(page.getByText(/A bill was missing/)).toBeVisible();
  await open(page, `${bankAt}/match?show=matched`);
  await page
    .getByRole("row", { name: /CHQ 77/ })
    .getByRole("button", { name: /^Undo/ })
    .click();
  await expect(page.getByRole("row", { name: /CHQ 77/ })).toHaveCount(0);

  // Two lines of the bank for one entry: they must make its amount together.
  await page
    .getByRole("row", { name: /TRF FROM SINKOR/ })
    .getByRole("button", { name: /^Undo/ })
    .click();
  await expect(page.getByRole("row", { name: /TRF FROM SINKOR/ })).toHaveCount(0);
  await open(page, `${bankAt}/match`);
  await line(page, "CHQ 77").getByRole("link").click();
  await page.getByRole("radio", { name: /^It is in the books/ }).check();
  await page.getByRole("checkbox", { name: "Other lines of the bank belong to it" }).check();
  await page.getByRole("checkbox", { name: /TRF FROM SINKOR/ }).check();
  await expect(page.getByText("The lines of the bank: US$210.00")).toBeVisible();
  const entries = page.getByRole("form", { name: "It is in the books" });
  for (const amount of ["US$250.00", "-US$40.00"]) {
    const row = entries
      .getByRole("listitem")
      .filter({ hasText: ` 20` })
      .filter({ hasText: amount });
    if (!(await row.first().getByRole("checkbox").isChecked()))
      await row.first().getByRole("checkbox").check();
  }
  await expect(page.getByText("That is the amount of the bank.")).toBeVisible();
  await page.getByRole("button", { name: "Match them" }).click();
  await expect(page.getByText("Every line of the statement is matched.")).toBeVisible();
});

test("a connected bank brings its lines, and its key is never shown", async ({ page }, info) => {
  await signInAs(page, "accountant");
  await open(page, `${bankAt}/match`);
  // Only the owner connects a bank.
  await expect(page.getByRole("heading", { name: "Connect the bank" })).toHaveCount(0);
  await page.context().clearCookies();
  await signInAs(page, "owner");
  await open(page, `${bankAt}/match`);
  const connect = page.getByRole("form", { name: "Connect the bank" });
  await connect.getByLabel(/^Access key/).fill("a-wrong-key-of-somebody");
  await connect.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("button", { name: "Get new lines" })).toBeVisible();
  await page.getByRole("button", { name: "Get new lines" }).click();
  await expect(page.getByText(/does not accept the access key/).first()).toBeVisible();
  await confirm(page, "Disconnect", "Disconnect");

  await connect.getByLabel(/^Access key/).fill(KEY);
  await connect.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: "Get new lines" }).click();
  await expect(line(page, "AGAIN")).toContainText("by your rule");
  await fits(page, info, "finance-bank-connected");
  expect(await page.content()).not.toContain(KEY);
  // Asked again, the same line comes once.
  await page.getByRole("button", { name: "Get new lines" }).click();
  await expect(line(page, "AGAIN")).toHaveCount(1);
  await line(page, "AGAIN")
    .getByRole("button", { name: /^Enter/ })
    .click();
  await expect(line(page, "AGAIN")).toHaveCount(0);
  await confirm(page, "Disconnect", "Disconnect");
  await expect(connect).toBeVisible();

  await open(page, "/accounts/rules");
  await fits(page, info, "finance-bank-rules");
  await expect(page.getByRole("row", { name: /MAINT FEE/ }).first()).toBeVisible();
});

test("a cash box is counted, and a difference needs its reason", async ({ page }, info) => {
  await signInAs(page, "accountant");
  cashAt = await addAccount(page, cash, "Cash", "185");
  await page.getByRole("link", { name: "Count the cash" }).click();
  await page.getByLabel("How many of US$100.00").fill("1");
  await page.getByLabel("How many of US$20.00").fill("4");
  await expect(page.getByLabel(/^Counted in total/)).toHaveValue("180.00");
  await expect(page.getByText("US$5.00 is missing.")).toBeVisible();
  await fits(page, info, "finance-cash-count");
  await page.getByRole("button", { name: "Save the count" }).click();
  await expect(page.getByText("Write down why")).toBeVisible();
  await page.getByLabel(/^Why is there a difference/).fill("Change given wrong");
  await page.getByRole("button", { name: "Save the count" }).dblclick();
  await expect(page.getByText("The count is saved.")).toBeVisible();
  await expect(page.getByRole("row", { name: /^1 of US\$100\.00/ })).toContainText("100.00");
  await expect(page.getByText(/Reason: Change given wrong/)).toBeVisible();
  await fits(page, info, "finance-cash-counted");
  await open(page, cashAt);
  await expect(page.getByRole("region", { name: "Counts" }).getByRole("row")).toHaveCount(2);
  await expect(page.getByText("Cash, US$180.00")).toBeVisible();
  // Counted again on the same evening, the box is right.
  await page.getByRole("link", { name: "Count the cash" }).click();
  await page.getByLabel(/^Counted in total/).fill("180");
  await expect(page.getByText("The box and the books are the same.")).toBeVisible();
});

test("staff do not see statements, reports or counts", async ({ page }) => {
  await signInAs(page, "staff");
  for (const path of [
    `${bankAt}/match`,
    `${bankAt}/upload`,
    `${cashAt}/count`,
    "/accounts/rules",
  ]) {
    await page.goto(path);
    await expect(page.getByText(run)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Finish|Choose the file|Save the count/ }),
    ).toHaveCount(0);
  }
  // Nor the page of the other kind of account.
  await page.context().clearCookies();
  await signInAs(page, "accountant");
  expect((await page.request.get(`${cashAt}/match`)).status()).toBe(404);
  expect((await page.request.get(`${bankAt}/count`)).status()).toBe(404);
});
