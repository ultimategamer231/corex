// Giving in the browser (docs/church-plan.md, CHU-07 to CHU-14): two people count, one
// closes, corrections need a pastor, and names stay with the treasurer.
import { type Browser, expect, type Page, test } from "@playwright/test";
import { open, type Role, signInAs, unique } from "./helpers";

// The last test opens the names to the pastors for a moment.
test.describe.configure({ mode: "serial" });

async function personIn(browser: Browser, role: Role): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, role);
  return page;
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

async function openDay(page: Page, date: string) {
  await open(page, "/giving");
  await page.getByRole("button", { name: "Count an offering" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Day" }).fill(date);
  await page.getByRole("button", { name: "Open the day" }).click();
  await expect(page.getByRole("heading", { name: "Offering count" })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

async function countAs(page: Page, usd: string, lrd: string) {
  const form = page.getByRole("form", { name: "My count" });
  const tithes = form.getByRole("group", { name: "Tithes" });
  await tithes.getByLabel("US dollars").fill(usd);
  await tithes.getByLabel("Liberian dollars").fill(lrd);
  await form.getByRole("button", { name: "Save my count" }).click();
  await expect(form).toBeHidden();
}

test("two people count, the treasurer closes, a pastor approves a correction", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const [treasurer, secretary, pastor] = await Promise.all([
    personIn(browser, "treasurer"),
    personIn(browser, "secretary"),
    personIn(browser, "admin"),
  ]);
  // Saving refreshes the pages, not the finished files: another service worker in the middle of
  // a visit once left a page waiting for ever.
  const worker = async () => (await treasurer.request.get("/serwist/sw.js")).text();
  const before = await worker();
  const date = daysAgo(300);
  await openDay(treasurer, date);

  // Two envelopes in a row, without opening the form again.
  await treasurer.getByRole("button", { name: "Add an envelope" }).click();
  const dialog = treasurer.getByRole("dialog");
  for (const amount of ["20", "35.50"]) {
    await dialog.getByLabel("Member", { exact: true }).fill("grace");
    await dialog.getByRole("button", { name: /Grace Toe/ }).click();
    await dialog.getByLabel("Amount").fill(amount);
    await dialog.getByLabel("Currency").selectOption("USD");
    await dialog.getByRole("button", { name: "Save and next" }).click();
    await expect(dialog.getByText("Saved. Next envelope.")).toBeVisible();
    await expect(dialog.getByLabel("Amount")).toHaveValue("");
    await expect(dialog.getByLabel("Member", { exact: true })).toBeFocused();
  }
  await treasurer.keyboard.press("Escape");
  await expect(treasurer.getByText("Envelopes with a name (2)")).toBeVisible();

  await countAs(treasurer, "642", "48,500");
  await expect(treasurer.getByText("Now somebody else counts")).toBeVisible();
  expect(await worker()).toBe(before);
  await expect(treasurer.getByRole("button", { name: "Close the day" })).toHaveCount(0);

  // Neither on the page nor in what the server sent for it.
  const knowsNothing = async () => {
    await expect(secretary.getByRole("main")).not.toContainText("642");
    expect(await (await secretary.request.get(secretary.url())).text()).not.toMatch(
      /642\.00|64200/,
    );
  };
  // CHU-08: the second counter sees that somebody counted, and not what.
  await openDay(secretary, date);
  await expect(secretary.getByText("Counted by Moses Dennis")).toBeVisible();
  await knowsNothing();
  await expect(secretary.getByText("Grace Toe")).toHaveCount(0);
  await countAs(secretary, "624", "48,500");
  await expect(secretary.getByText("not the same: Tithes in US dollars.")).toBeVisible();
  await knowsNothing();
  await secretary.getByRole("button", { name: "Change my count" }).click();
  await countAs(secretary, "642", "48,500");
  await expect(secretary.getByText("Two people agree")).toBeVisible();

  await treasurer.reload();
  await treasurer.waitForLoadState("networkidle");
  await treasurer.getByRole("button", { name: "Close the day" }).click();
  await expect(treasurer.getByRole("dialog")).toContainText("L$48,500.00 and US$642.00 counted");
  await treasurer
    .getByRole("dialog")
    .getByRole("button", { name: "Close the day", exact: true })
    .click();
  await expect(treasurer.getByText("Closed by the treasurer")).toBeVisible();
  await expect(treasurer.getByRole("button", { name: "Add an envelope" })).toHaveCount(0);

  // CHU-09: asked by one, approved by another, the counted day stays as it was.
  const reason = `Counted twice ${unique()}`;
  await treasurer.getByRole("button", { name: "Correct the gift of Grace Toe" }).first().click();
  await dialog.getByLabel(/What it should be/).fill("0");
  await dialog.getByLabel("The money counted that day was wrong too").check();
  await dialog.getByLabel("What went wrong").fill(reason);
  await dialog.getByRole("button", { name: "Ask for the correction" }).click();
  await expect(treasurer.getByText(reason)).toBeVisible();
  await expect(treasurer.getByRole("button", { name: /^Approve/ })).toHaveCount(0);

  await open(pastor, "/giving/corrections");
  const asked = pastor.getByRole("listitem").filter({ hasText: reason });
  await expect(asked).toContainText("An envelope.");
  await expect(pastor.getByText("Grace Toe")).toHaveCount(0);
  await asked.getByRole("button", { name: /^Approve/ }).click();
  await pastor.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(asked.getByText("Approved", { exact: true })).toBeVisible();

  await treasurer.reload();
  const table = treasurer.getByRole("table");
  await expect(table.getByRole("row", { name: /^Counted/ })).toContainText("US$642.00");
  await expect(table.getByRole("row", { name: /^After corrections/ })).toContainText("US$6");
});

test("mobile money counts after a check, and each payment once (CHU-11)", async ({ page }) => {
  await signInAs(page, "treasurer");
  const number = `MP${unique()}`;
  const amount = `7.${unique().slice(-2)}`;
  await open(page, "/giving/payments");
  const dialog = page.getByRole("dialog");
  async function add(reference: string) {
    await page.getByRole("button", { name: "Add a payment" }).click();
    await dialog.getByLabel("Or a name").fill("A friend of the church");
    await dialog.getByLabel("Amount").fill(amount);
    await dialog.getByLabel("Currency").selectOption("USD");
    await dialog.getByLabel("Paid with").selectOption("orange_money");
    await dialog.getByLabel("Number of the payment").fill(reference);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
  }
  await add(number);
  const row = page.getByRole("listitem").filter({ hasText: `number ${number}` });
  await expect(row.getByText("To check")).toBeVisible();
  await row.getByRole("button", { name: /^Check/ }).click();
  await dialog.getByRole("button", { name: "Yes, the money is there" }).click();
  await expect(row.getByText("Checked")).toBeVisible();
  await add(number.toLowerCase());
  await expect(dialog.getByText("already written down")).toBeVisible();
});

test("the treasurer finds a member by name and sees what they gave, nothing else", async ({
  page,
}) => {
  await signInAs(page, "treasurer");
  await open(page, "/members");
  await page.getByLabel("Name or number").fill("mercy");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("link", { name: /Mercy Tokpa/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mercy Tokpa");
  await expect(page.getByText("L$2,500.00").first()).toBeVisible();
  expect(await page.content()).not.toContain("0880 003 318");
});

test("names stay with the treasurer until the church opens them (CHU-14)", async ({ browser }) => {
  const [pastor, treasurer] = await Promise.all([
    personIn(browser, "admin"),
    personIn(browser, "treasurer"),
  ]);
  await open(pastor, "/giving");
  await expect(pastor.getByRole("link", { name: "Mobile money and bank" })).toHaveCount(0);
  await pastor.goto("/giving/payments");
  await expect(pastor).toHaveURL(/\/giving$/);

  await open(pastor, "/settings?tab=giving");
  await pastor.getByRole("button", { name: "Let pastors see names" }).click();
  await pastor.getByRole("button", { name: "Open them" }).click();
  await expect(pastor.getByText("The treasurer and the pastors see who gave what.")).toBeVisible();
  await open(pastor, "/giving/payments");
  await expect(pastor.getByText("Grace Toe").first()).toBeVisible();
  await expect(pastor.getByRole("button", { name: /^Check/ })).toHaveCount(0);

  await open(treasurer, "/giving");
  await expect(treasurer.getByText("Opened by Emmanuel Sumo")).toBeVisible();

  await open(pastor, "/settings?tab=giving");
  await pastor.getByRole("button", { name: "Keep names with the treasurer" }).click();
  await pastor.getByRole("button", { name: "Close them" }).click();
  await expect(pastor.getByText("Only the treasurer sees who gave what.")).toBeVisible();
});
