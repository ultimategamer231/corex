// Closing a month and opening it again, and an entry by hand (FIN-11, FIN-32 to FIN-35). The month is the
// first one of the books, in which no other test writes. Each step looks at what is there first, so a
// second try can start from any of them.
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { confirm, open, PASSWORD, signInAs } from "./helpers";

// The books of the test business begin 90 days ago (packages/db/src/fixtures/finance.ts).
const start = new Date(Date.now() - 90 * 86_400_000);
const month = start.toISOString().slice(0, 7);
const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0))
  .toISOString()
  .slice(0, 10);
const short = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(start);
const name = `${short} ${start.getUTCFullYear()}`;
const page1 = `/closing/${month}`;

const fits = async (page: Page, info: TestInfo, shot: string) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) await saveScreenshot(page, info, `${shot}-${width}`);
  }
  await setWidth(page, 1440);
};

const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** Closes the month from its page, with a reason for everything that is still open. */
async function close(page: Page) {
  const form = page.getByRole("form", { name: `Close ${name}` });
  await form.getByRole("button", { name: `Close ${short}` }).click();
  await expect(form.getByText("Look at both reports first, then tick this.")).toBeVisible();
  await form.getByRole("checkbox", { name: /^I have looked at/ }).check();
  const why = form.getByLabel("Why it closes without this");
  const open = await why.count();
  if (open > 0) {
    await form.getByRole("button", { name: `Close ${short}` }).click();
    await expect(
      form.getByText("Finish this, or write why the month closes without it.").first(),
    ).toBeVisible();
    for (let i = 0; i < open; i++) await why.nth(i).fill("Compared on paper");
  }
  await form.getByRole("button", { name: `Close ${short}` }).click();
  await expect(page.getByText(`${name} is closed.`)).toBeVisible();
}

test("a month closes, opens again with the password, and closes with both figures kept", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(10_000);
  await signInAs(page, "accountant");
  await open(page, page1);
  if ((await title(page).innerText()) === `Close ${name}`) {
    // The value of the foreign money on the last day comes first.
    const rate = page.getByText(`Missing for ${name}`);
    if (await rate.isVisible()) {
      await expect(page.getByRole("button", { name: `Close ${short}` })).toHaveCount(0);
      await fits(page, info, "finance-month-to-close");
      await page.getByRole("link", { name: /^Go there: Exchange rates/ }).click();
      const card = page.getByRole("form", { name: `Exchange rate at the end of ${name}` });
      await card.getByRole("textbox").first().fill("190");
      await card.getByRole("button", { name: "Save the rate" }).click();
      // The card asks for the next month now.
      await expect(card).toHaveCount(0);
      await open(page, page1);
      await expect(rate).toHaveCount(0);
    }
    await close(page);
  }
  await expect(title(page)).toHaveText(name);
  await fits(page, info, "finance-month-closed");

  // Nothing goes into it any more: the server says so, beside the field or above the form.
  await open(page, "/journal/new");
  const entry = page.getByRole("form", { name: "New entry by hand" });
  await entry.getByLabel("Date").fill(lastDay);
  await entry.getByLabel("What it is for").fill("Too late");
  await entry
    .getByLabel(/^Account/)
    .nth(0)
    .selectOption({ index: 1 });
  await entry
    .getByLabel(/^Debit/)
    .nth(0)
    .fill("5");
  await entry
    .getByLabel(/^Account/)
    .nth(1)
    .selectOption({ index: 2 });
  await entry
    .getByLabel(/^Credit/)
    .nth(1)
    .fill("5");
  await entry.getByRole("button", { name: "Book the entry" }).click();
  await expect(entry.getByText(`${name} is closed.`).first()).toBeVisible();

  // The accountant can only ask; the page of the Owner does not open for them.
  await open(page, `${page1}/open`);
  await expect(title(page)).toHaveText(name);
  if (await page.getByRole("button", { name: "Ask the Owner to open it" }).isVisible())
    await confirm(page, "Ask the Owner to open it", "Ask the Owner", "A bill was forgotten");
  await expect(page.getByText("asked the Owner to open it. There is no answer yet.")).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, "owner");
  await open(page, `${page1}/open`);
  await expect(title(page)).toHaveText(`Open ${name} again?`);
  await expect(page.getByText("“A bill was forgotten”")).toBeVisible();
  await fits(page, info, "finance-month-open-again");
  const form = page.getByRole("form", { name: `Open ${name} again?` });
  await form.getByLabel(/^Password|password/).fill("not-my-password");
  await form.getByRole("button", { name: `Open ${short} for 3 days` }).click();
  await expect(form.getByText("This is not your password.")).toBeVisible();
  await form.getByLabel(/^Password|password/).fill(PASSWORD);
  await form.getByRole("button", { name: `Open ${short} for 3 days` }).click();
  await expect(page.getByText(`${name} is open again.`)).toBeVisible();

  await close(page);
  // Both reports are there, and the newer one shows the figures before it.
  const kept = page.getByRole("table");
  expect(await kept.getByRole("link").count()).toBeGreaterThan(1);
  await kept.getByRole("link").first().click();
  await expect(title(page)).toHaveText(`Kept figures of ${name}`);
  await fits(page, info, "finance-kept-figures");
  const file = await page.request.get(
    (await page.getByRole("link", { name: "PDF" }).getAttribute("href")) ?? "",
  );
  expect(file.headers()["content-type"]).toBe("application/pdf");
});

test("an entry by hand needs two equal sides, and is booked back on the first", async ({
  page,
}, info) => {
  const memo = `Electricity to come ${Date.now().toString(36)}`;
  await signInAs(page, "accountant");
  await open(page, "/journal");
  await page.getByRole("link", { name: "New entry by hand" }).click();
  const form = page.getByRole("form", { name: "New entry by hand" });
  await form.getByLabel("What it is for").fill(memo);
  await form
    .getByLabel(/^Account/)
    .nth(0)
    .selectOption({ label: await label(page, "Electricity and water") });
  await form
    .getByLabel(/^Debit/)
    .nth(0)
    .fill("140");
  await form
    .getByLabel(/^Account/)
    .nth(1)
    .selectOption({ label: await label(page, "Costs without a bill yet") });
  await form
    .getByLabel(/^Credit/)
    .nth(1)
    .fill("104");
  await expect(form.getByText(/US\$36\.00/)).toBeVisible();
  await form.getByRole("button", { name: "Book the entry" }).click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  await fits(page, info, "finance-by-hand");
  await form
    .getByLabel(/^Credit/)
    .nth(1)
    .fill("140");
  await form.getByRole("checkbox", { name: /^Book it back/ }).check();
  await form.getByRole("button", { name: "Book the entry" }).click();
  await expect(title(page)).toHaveText(memo);
  await fits(page, info, "finance-by-hand-done");
  await confirm(page, "Take it back", "Take it back", "The bill came today");
  await expect(page.getByRole("main").getByText("Taken back", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Take it back" })).toHaveCount(0);
});

/** Accounts are listed with their number: "6110 Electricity and water". */
async function label(page: Page, account: string) {
  const option = page.getByRole("option", { name: new RegExp(`${account}$`) }).first();
  return (await option.innerText()).trim();
}
