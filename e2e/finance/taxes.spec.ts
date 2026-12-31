// Sales tax from the settings to the tax office: a tax and its rules, tax inside everyday
// money (also written down without internet), the return, its payment, and what is booked
// after a return was handed in (FIN-25, FIN-26, FIN-69, FIN-70).
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  outboxItems,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

let levy = "";
/** The period this run hands in. A second try takes the next one. */
let period = "";
let firstOfMonth = "";
let handedIn = "";

const fits = async (page: Page, shot: [Parameters<typeof saveScreenshot>[1], string]) => {
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) await saveScreenshot(page, shot[0], `${shot[1]}-${width}`);
  }
};

const iso = (month: string, day: number) => {
  const at = new Date(`1 ${month} 12:00 UTC`);
  return `${at.toISOString().slice(0, 8)}${String(day).padStart(2, "0")}`;
};

/** Money in or out with the levy inside its amount. */
async function write(page: Page, kind: "income" | "expense", amount: string, day: string) {
  const form = page.getByRole("form", {
    name: kind === "income" ? "Write down money in" : "Write down money out",
  });
  await form.getByRole("textbox", { name: "Amount", exact: true }).fill(amount);
  await form
    .getByRole("combobox", { name: kind === "income" ? "Paid into" : "Paid from", exact: true })
    .selectOption({ label: "Cash box (USD)" });
  await form
    .getByRole("combobox", { name: "What it was for", exact: true })
    .selectOption({ index: 1 });
  await form.getByLabel("Date").fill(day);
  await form.getByLabel("Tax in it").selectOption({ label: `${levy} 10%` });
  await form.getByRole("button", { name: /^Save/ }).click();
}

test("a tax, when it counts and how often it is handed in", async ({ page }) => {
  levy = `Levy ${Date.now().toString(36)}`;
  await signInAs(page, "accountant");
  await open(page, "/settings/taxes");
  await page.getByRole("button", { name: "Add a tax" }).click();
  const add = page.getByRole("form", { name: "Add a tax" });
  await add.getByLabel("Name").fill(levy);
  await add.getByLabel("Percent").fill("12");
  await add.getByLabel(/^Where/).fill("The tax office, on the phone");
  await add.getByRole("button", { name: "Save" }).click();
  const row = page.getByRole("row", { name: new RegExp(levy) });
  await expect(row).toContainText("12%");
  await expect(row).toContainText("The tax office, on the phone");

  // Another percentage from a day on. What is older keeps its own.
  await row.getByRole("button", { name: "The percentage changes" }).click();
  const rate = page.getByRole("dialog");
  await rate.getByRole("textbox", { name: "Percent" }).fill("10");
  await rate.getByLabel("First day").fill("2020-01-01");
  await rate.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("10% since 1 Jan 2020");
  await expect(row).toContainText("12%");

  // The country has its own page of what is known, with where it comes from.
  const known = page.getByRole("region", { name: "What we know about Liberia" });
  await expect(known.getByRole("link").first()).toHaveAttribute("href", /^https:/);

  const form = page.getByRole("form", { name: "Your tax return" });
  await form.getByLabel("One return is for").selectOption({ label: "one month" });
  // closing.spec.ts closes the month of 90 days ago and all before it, so the returns start after it.
  const firstDay = form.getByLabel("First month made here");
  const closed = new Date(Date.now() - 90 * 86_400_000);
  const after = new Date(Date.UTC(closed.getUTCFullYear(), closed.getUTCMonth() + 1, 1));
  // Another test may have booked a tax this month; the page would start the returns there.
  const first = after.toISOString().slice(0, 10);
  if ((await firstDay.inputValue()) !== first) await firstDay.fill(first);
  await form.getByLabel("Days until it has to be there").fill("400");
  await expect(form.getByLabel("Days until it has to be there")).toHaveValue("400");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText(/366/)).toBeVisible();
  await form.getByLabel("Days until it has to be there").fill("20");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Saved.")).toBeVisible();
});

test("tax inside money in and out, also written down without internet", async ({
  page,
  context,
}, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, "/taxes");
  const next = page.getByRole("region", { name: /^\w+ \d{4}$/ });
  period = await next.getByRole("heading").innerText();
  firstOfMonth = iso(period, 1);

  await open(page, "/transactions/new?type=expense");
  await write(page, "expense", "55", iso(period, 9));
  await expect(page.getByText(/^Saved/).first()).toBeVisible();

  await open(page, "/transactions/new?type=income");
  await context.setOffline(true);
  await write(page, "income", "110", iso(period, 8));
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => outboxItems(page, "finance"), { timeout: 15_000 }).toHaveLength(0);

  await open(page, "/taxes");
  await expect(next.getByRole("row", { name: `${levy} 10%` }).first()).toContainText("100.00");
  await expect(next).toContainText("To hand over");
  await expect(next).toContainText("US$5.00");
  await fits(page, [testInfo, "finance-taxes"]);
});

test("the return is handed in and paid once", async ({ page }, testInfo) => {
  await signInAs(page, "accountant");
  await open(page, "/taxes");
  await page.getByRole("button", { name: "I handed it in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Number/).fill("LRA-7781");
  await dialog.getByRole("button", { name: /^(Save|I handed it in)$/ }).dblclick();
  await expect(dialog).toBeHidden();
  await open(page, "/taxes");
  await expect(
    page.getByRole("region", { name: "Returns" }).getByRole("link", { name: period }),
  ).toHaveCount(1);
  await page.getByRole("region", { name: "Returns" }).getByRole("link", { name: period }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(period);
  handedIn = new URL(page.url()).pathname;
  await expect(page.getByText("LRA-7781")).toBeVisible();

  await page.getByRole("button", { name: "Write down the payment" }).click();
  const pay = page.getByRole("dialog");
  await expect(pay.getByRole("textbox", { name: "Amount" })).toHaveValue("5.00");
  await pay.getByRole("button", { name: "Save" }).dblclick();
  await expect(pay).toBeHidden();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel payment" })).toHaveCount(1);
  await fits(page, [testInfo, "finance-tax-return"]);

  await confirm(page, "Cancel payment", "Cancel payment", "Wrong account");
  await expect(page.getByText("To be paid", { exact: true }).first()).toBeVisible();
});

test("what is booked later is shown, and goes into a correction", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/transactions/new?type=income");
  await write(page, "income", "22", firstOfMonth);
  await expect(page.getByText(/^Saved/).first()).toBeVisible();
  await open(page, "/");
  await expect(page.getByRole("link", { name: /tax returns? changed/i })).toBeVisible();

  await open(page, handedIn);
  const changed = page.getByRole("region", { name: "Changed after it was handed in" });
  await expect(changed).toContainText("1 entry, US$2.00 tax");
  // The figures of the return itself stay as they were.
  await expect(page.getByText("US$5.00").first()).toBeVisible();
  await changed.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^(Save|Make)/ }).click();
  await expect(dialog).toBeHidden();
  await expect(changed).toBeHidden();
  await open(page, "/taxes");
  await expect(
    page
      .getByRole("region", { name: "Returns" })
      .getByRole("row", { name: /Correction/ })
      .first(),
  ).toContainText("US$2.00");
});

test("staff see no tax, and get no page of it", async ({ page }) => {
  await signInAs(page, "staff");
  await expect(page.getByRole("link", { name: /Sales tax/ })).toHaveCount(0);
  for (const path of ["/taxes", "/settings/taxes", handedIn]) {
    await open(page, path);
    await expect(page.getByRole("heading", { name: /^(Sales tax|Taxes|Tax return)/ })).toHaveCount(
      0,
    );
  }
});
