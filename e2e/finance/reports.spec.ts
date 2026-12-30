// Reports, the settings of the business, and the days of another Corex system (block F8 of
// docs/finance-plan.md): figures that open down to the document (FIN-30), both ways to count
// (FIN-31), the same figures in the files (FIN-08), and a day that is booked once (FIN-90).
import { expect, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow, expectNoSeriousA11yViolations, setWidth } from "../helpers";
import { open, signInAs } from "./helpers";

/** The money at the end of a row, in cents. */
const cents = async (page: Page, name: RegExp) => {
  const row = page.getByRole("row", { name }).last();
  const text = await row.getByRole("cell").nth(1).innerText();
  return Number(text.replace(/[^\d]/g, "")) * (text.trim().startsWith("-") ? -1 : 1);
};
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

test("the reports are listed, and an old address still finds its report", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/reports");
  await page.getByRole("link", { name: /^Balance sheet/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Balance sheet" })).toBeVisible();
  // Both sides, on any day somebody chooses.
  for (const day of [today(), daysAgo(15), daysAgo(33)]) {
    await open(page, `/reports/balance?day=${day}`);
    const has = await cents(page, /^Everything it has/);
    expect(has).toBeGreaterThan(0);
    expect(await cents(page, /^What it owes and the owner together/)).toBe(has);
  }
  await open(page, "/reports?report=payroll");
  await expect(page.getByRole("heading", { level: 1, name: "Payroll summary" })).toBeVisible();
  await open(page, "/reports/nothing");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("a figure opens the entries that make it, down to the document", async ({ page }) => {
  await signInAs(page, "accountant");
  const time = `period=own&from=${daysAgo(50)}&to=${daysAgo(25)}`;
  await open(page, `/reports/profit?${time}`);
  const rent = page.getByRole("row", { name: /^Rent/ });
  await expect(rent).toContainText("1,500.00");
  await rent.getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Rent" })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Together/ })).toContainText("1,500.00");
  await page.getByRole("link", { name: "Warehouse rent" }).click();
  await expect(page).toHaveURL(/\/transactions\//);

  // An invoice that nobody paid counts when it is sent, and not when it is paid.
  await open(page, `/reports/profit?${time}&basis=billed`);
  const billed = await cents(page, /^(Profit|Loss) /);
  await page.getByLabel("Count an invoice").selectOption("paid");
  await expect(page).toHaveURL(/basis=paid/);
  await expect(page.getByText("Why this differs from the profit on invoices")).toBeVisible();
  expect(await cents(page, /^(Profit|Loss) /)).toBeLessThan(billed);

  // The files come from the same choices.
  for (const [name, type] of [
    ["Download PDF", "application/pdf"],
    ["Download Excel", "spreadsheetml"],
  ] as const) {
    const href = await page.getByRole("link", { name }).getAttribute("href");
    expect(href).toContain("basis=paid");
    const file = await page.request.get(href ?? "");
    expect(file.headers()["content-type"]).toContain(type);
    expect(file.headers()["cache-control"]).toContain("no-store");
  }
});

test("the settings of the business: name, currencies, rates and categories", async ({ page }) => {
  const mark = Date.now().toString(36);
  await signInAs(page, "owner");
  await open(page, "/settings/business");
  const details = page.getByRole("form", { name: "Name and address" });
  await details.getByLabel("A line under the name").fill(`Since ${mark}`);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByText("Saved.")).toBeVisible();
  await page.reload();
  await expect(details.getByLabel("A line under the name")).toHaveValue(`Since ${mark}`);

  await open(page, "/settings/currencies");
  await expect(page.getByText("Main currency", { exact: true })).toBeVisible();
  if ((await page.getByText("West African CFA franc", { exact: true }).count()) === 0) {
    await page.getByRole("button", { name: "Add a currency" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/^Currency/).selectOption("XOF");
    await dialog.getByRole("button", { name: "Add a currency" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole("button", { name: "Add a rate" }).click();
  const rate = page.getByRole("dialog");
  await rate.getByLabel(/^One/).selectOption("USD");
  await rate.getByLabel(/^in/).selectOption("USD");
  await rate.getByLabel(/^is worth/).fill("600.5");
  await rate.getByRole("button", { name: "Save" }).click();
  await expect(rate.getByText("Choose two different currencies")).toBeVisible();
  await rate.getByLabel(/^in/).selectOption("XOF");
  await rate.getByRole("button", { name: "Save" }).click();
  await expect(rate).toBeHidden();
  await expect(page.getByText("1 USD = 600.5 XOF").first()).toBeVisible();
  // Typed the wrong way round: it asks before it saves.
  await page.getByRole("button", { name: "Add a rate" }).click();
  await rate.getByLabel(/^One/).selectOption("USD");
  await rate.getByLabel(/^in/).selectOption("LRD");
  await rate.getByLabel(/^is worth/).fill("0.0052");
  const right = rate.getByRole("checkbox", { name: /^This is far from the latest rate, 190/ });
  await expect(right).toBeVisible();
  await rate.getByRole("button", { name: "Save" }).click();
  await expect(rate.getByText("Check the exchange rate. Nothing was saved yet.")).toBeVisible();
  await rate.getByLabel(/^is worth/).fill("191");
  await expect(right).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("0.0052")).toHaveCount(0);
  // Offered at once where somebody needs it.
  await open(page, "/invoices/new");
  await expect(page.getByLabel(/^Currency/).locator("option")).toContainText(["XOF"]);

  await open(page, "/settings/categories");
  await page.getByRole("button", { name: "Add a category" }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel(/^Name/).fill(`AAA ${mark}`);
  await add.getByLabel(/^Kind/).selectOption("cost");
  await add.getByRole("button", { name: "Add a category" }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(`AAA ${mark}`) })).toContainText(
    "Money out",
  );
  const row = page.getByRole("row", { name: new RegExp(`AAA ${mark}`) });
  await row.getByRole("button", { name: /^Hide/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hide", exact: true }).click();
  await expect(row).toContainText("Hidden");
});

test("the accountant sees the settings of the books, not the people", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/settings");
  await expect(page.getByRole("link", { name: /^Currencies/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^People/ })).toHaveCount(0);
  expect((await page.request.get("/settings/people")).status()).toBe(404);
});

test("a day of another system is taken with its key, and booked once", async ({
  page,
  request,
}) => {
  // Every run is a shop of its own.
  const shop = `shop-${Date.now().toString(36)}`;
  const name = `Shop ${shop.slice(5)}`;
  const day = daysAgo(1);
  const message = {
    version: 1,
    system: "pos",
    shop,
    shop_name: name,
    day,
    revision: 1,
    currency: "USD",
    sales: [{ group: "Groceries", net_minor: 10_000 }],
    received: [{ way: "cash", name: "Till 1", amount_minor: 10_000 }],
  };
  const send = (data: unknown, key = "only-for-the-browser-tests") =>
    request.post("/api/day-totals", { data, headers: { Authorization: `Bearer ${key}` } });

  expect((await send(message, "wrong")).status()).toBe(401);
  expect((await request.post("/api/day-totals", { data: message })).status()).toBe(401);
  const wrong = await send({ ...message, received: [{ ...message.received[0], amount_minor: 1 }] });
  expect(wrong.status()).toBe(422);
  expect(await wrong.json()).toMatchObject({ ok: false, difference: -9_999 });
  const taken = await send(message);
  expect(taken.status()).toBe(200);
  expect(await taken.json()).toMatchObject({ ok: true, status: "waiting", repeated: false });
  // Twice at the same moment, and other figures for the same day.
  const again = await Promise.all([send(message), send(message)]);
  for (const answer of again) expect(await answer.json()).toMatchObject({ repeated: true });
  const other = await send({
    ...message,
    sales: [{ group: "Groceries", net_minor: 9_000 }],
    received: [{ ...message.received[0], amount_minor: 9_000 }],
  });
  expect(other.status()).toBe(409);
  expect(await other.json()).toMatchObject({ revision: 1 });

  await signInAs(page, "accountant");
  await expect(page.getByText(/of (another|other) systems? waits?/)).toBeVisible();
  await open(page, "/day-totals");
  await page.getByRole("link", { name: `Choose the accounts: ${name}, USD` }).click();
  const form = page.getByRole("form", { name: "Choose the accounts" });
  for (const width of [360, 1440]) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
  }
  await form.getByLabel(/^Till 1/).selectOption("");
  await form.getByRole("button", { name: "Save the accounts" }).click();
  await expect(form.getByText("Choose an account for every name").first()).toBeVisible();
  await form.getByLabel(/^Till 1/).selectOption({ label: "Cash box" });
  await form.getByRole("button", { name: "Save the accounts" }).click();
  await expect(form.getByText("Saved, 1 day booked.")).toBeVisible();

  await open(page, "/day-totals");
  await page
    .getByRole("row", { name: new RegExp(name) })
    .getByRole("link")
    .click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(name) })).toBeVisible();
  await expect(page.getByText("Booked", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open the entry" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Entry / })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Total/ }).getByText("100.00")).toHaveCount(2);
  await page.getByRole("link", { name: "Open the document" }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(name) })).toBeVisible();

  // Corrected: the first version stays visible, and only the second counts.
  const next = await send({
    ...message,
    revision: 2,
    sales: [{ group: "Groceries", net_minor: 9_000 }],
    received: [{ ...message.received[0], amount_minor: 9_000 }],
  });
  expect(await next.json()).toMatchObject({ status: "booked" });
  await page.reload();
  await expect(page.getByText("This version no longer counts.")).toBeVisible();
});

test("Staff see no day of another system", async ({ page }) => {
  await signInAs(page, "staff");
  expect((await page.request.get("/day-totals")).status()).toBe(404);
});
