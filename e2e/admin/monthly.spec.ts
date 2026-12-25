// Clients who pay by the month, and maintenance (docs/monthly-billing-plan.md): added in the
// form, the first invoice made on the day of going live, paid, a second one for three months,
// extras, stopping and staying. The dates themselves are tested day by day in
// packages/db/test/admin-monthly.db.test.ts. Uses its own clients.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { open, OWNER_STATE } from "./helpers";

test.use({ storageState: OWNER_STATE });
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const CLIENT = "Sunset Grill and Bar";
const BOUGHT = "Harper Trading Post";
let clientPath = "";
let boughtPath = "";

const today = () => new Date().toISOString().slice(0, 10);

/** Fills the parts of "New client" that every client needs. */
async function newClient(page: Page, name: string) {
  await open(page, "/clients/new");
  const form = page.getByRole("form", { name: "New client" });
  await form.getByLabel("Name").first().fill(name);
  await form.getByLabel("Name").nth(1).fill("Miatta Fahnbulleh");
  await form.getByLabel("Phone or WhatsApp").fill("+231 77 555 0777");
  await form.getByLabel("Product").selectOption("loyalty");
  return form;
}

async function goLive(page: Page) {
  await page.getByRole("button", { name: "Edit deployment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("State").selectOption("live");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("a monthly client: setup, going live, the first invoice, and paying it", async ({ page }) => {
  await setWidth(page, 1440);
  const form = await newClient(page, CLIENT);
  await form.getByLabel("They pay").selectOption("month");
  await expect(form.getByLabel("Payment split (%)")).toHaveCount(0);
  await form.getByLabel("Setup, once").fill("150");
  await form.getByRole("button", { name: "Add client" }).click();
  await expect(form.getByText("Enter the price per month")).toBeVisible();
  await form.getByLabel(/Price per month/).fill("45");
  await form.getByRole("button", { name: "Add extra" }).click();
  await form.getByLabel("Extra 1", { exact: true }).fill("Extra branch");
  await form.getByLabel("How many").fill("2");
  await form.getByRole("button", { name: "Add client" }).click();
  await expect(form.getByText("Extra 1: enter a price above zero")).toBeVisible();
  await form.getByLabel(/Each per month/).fill("20");
  await form.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByRole("heading", { level: 1, name: CLIENT })).toBeVisible({
    timeout: 15_000,
  });
  clientPath = new URL(page.url()).pathname;
  await page.waitForLoadState("networkidle");

  // The setup is one payment, called by its name.
  await expect(page.getByRole("list", { name: "Milestones" })).toContainText("US$150.00");
  await expect(page.getByRole("link", { name: "Create invoice for the setup" })).toBeVisible();
  await expect(page.getByText("The day it goes live")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create next invoice" })).toHaveCount(0);

  await goLive(page);
  await expect(page.getByText(/The invoice for the first month is ready to send/)).toBeVisible();
  await page.getByRole("link", { name: "Draft invoice" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Draft invoice" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Monthly", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Monthly payment").first()).toBeVisible();
  await expect(page.getByText("US$85.00").first()).toBeVisible();

  // It has no terms to choose; it is due by itself.
  await page.getByRole("link", { name: "Edit draft" }).click();
  const draft = page.getByRole("form", { name: "Invoice draft" });
  await expect(draft.getByText(/the last day already paid/)).toBeVisible();
  await expect(draft.getByLabel("Payment terms (days)")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await draft.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Draft invoice" })).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Send invoice" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send invoice" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^CX-/);

  await open(page, "/subscriptions");
  const row = page
    .getByRole("region", { name: "Paid by the month" })
    .getByRole("row", { name: new RegExp(CLIENT) });
  await expect(row).toContainText("US$85.00");
  await expect(row).toContainText("Due soon");
  await row.getByRole("link", { name: /CX-/ }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

  await open(page, "/subscriptions");
  await expect(row).toContainText("Active");
  await open(page, `/clients?q=${encodeURIComponent(CLIENT)}`);
  await expect(page.getByRole("region", { name: "Clients" })).toContainText(/Paid until/);
});

test("three months on one invoice, a new price, then stopping and staying", async ({ page }) => {
  await open(page, clientPath);
  await page.getByRole("button", { name: "Edit subscription" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/Price per month/)).toHaveValue("45.00");
  await dialog.getByLabel(/Price per month/).fill("50");
  await dialog.getByRole("button", { name: "Remove extra 1" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("US$50.00 a month")).toBeVisible();
  await expect(page.getByRole("list", { name: "Extras" })).toHaveCount(0);

  await page.getByRole("button", { name: "Create next invoice" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("It covers").selectOption("3");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Draft invoice" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("US$150.00").first()).toBeVisible();

  // An open invoice blocks a change to yearly, with the reason.
  await open(page, clientPath);
  await page.getByRole("button", { name: "Edit subscription" }).click();
  await dialog.getByLabel("They pay").selectOption("year");
  await expect(dialog.getByLabel(/Price per year/)).toHaveValue("");
  await dialog.getByLabel(/Price per year/).fill("450");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText(/has an open invoice/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Client wants to stop" }).click();
  await expect(dialog.getByLabel("The day they told you")).toHaveValue(today());
  await dialog.getByRole("button", { name: "Set the stop date" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/no invoice goes past it/)).toBeVisible();
  await expect(page.getByText("Stopping").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Create next invoice" })).toHaveCount(0);

  await page.getByRole("button", { name: "They are staying" }).click();
  await dialog.getByRole("button", { name: "Keep client" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/no invoice goes past it/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create next invoice" })).toBeVisible();

  await open(page, `${clientPath}?tab=activity`);
  await expect(page.getByRole("main")).toContainText("Changed subscription");
});

test("the owner gives more days, and the client's system hears it (END-07, END-09)", async ({
  page,
  request,
}) => {
  await open(page, clientPath);
  const number = await page.getByLabel("System number (COREX_SYSTEM_ID)").inputValue();
  await expect(page.getByText(/this system cannot close by itself/)).toBeVisible();
  const ask = async () => {
    const answer = await request.get(`/api/system/${number}`);
    expect(answer.status()).toBe(200);
    expect(answer.headers()["cache-control"]).toBe("no-store");
    return (await answer.json()) as Record<string, unknown>;
  };
  const before = await ask();
  // Dates and yes-or-no facts only.
  expect(Object.keys(before).sort()).toEqual([
    "open_until",
    "stopping",
    "today",
    "unpaid",
    "view_until",
  ]);

  await page.getByRole("button", { name: "Give more days" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Give more days" }).click();
  await expect(dialog.getByText(/Say why|required/i).first()).toBeVisible();
  await dialog.getByLabel("Why").fill("Bank transfer on its way");
  await dialog.getByRole("button", { name: "Give more days" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Open until .*Bank transfer on its way/)).toBeVisible();
  // It has asked by now.
  await expect(page.getByText(/Connected, last asked/)).toBeVisible();
  await page.getByRole("button", { name: "Take the extra days back" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take back" }).click();
  await expect(page.getByRole("button", { name: "Give more days" })).toBeVisible();
  expect(await ask()).toEqual(before);

  expect((await request.get("/api/system/not-a-number")).status()).toBe(404);
  expect((await request.get("/api/system/00000000-0000-4000-8000-000000000000")).status()).toBe(
    404,
  );
});

test("maintenance for a client who bought the system", async ({ page }) => {
  await setWidth(page, 1440);
  const form = await newClient(page, BOUGHT);
  await form.getByLabel("Plan").selectOption("handover");
  await expect(form.getByLabel("They pay")).toHaveCount(0);
  await form.getByLabel("Contract amount").fill("1,500");
  await form.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByRole("heading", { level: 1, name: BOUGHT })).toBeVisible({
    timeout: 15_000,
  });
  boughtPath = new URL(page.url()).pathname;
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/They have no maintenance/)).toBeVisible();
  await goLive(page);

  await page.getByRole("button", { name: "Add maintenance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Price per year/).fill("300");
  // The first 60 days are free.
  await dialog.getByLabel("Starts on").fill(today());
  await dialog.getByRole("button", { name: "Add maintenance" }).click();
  await expect(dialog.getByText(/The warranty is free until/)).toBeVisible();
  await dialog.getByLabel("Starts on").fill("");
  await dialog.getByRole("button", { name: "Add maintenance" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("US$300.00 a year")).toBeVisible();
  await expect(page.getByText("In warranty").first()).toBeVisible();

  await open(page, "/subscriptions");
  await expect(
    page
      .getByRole("region", { name: "Paid by the year" })
      .getByRole("row", { name: new RegExp(BOUGHT) }),
  ).toContainText("Customer Loyalty · Maintenance");
});

test("the client pages and their dialogs pass at every width", async ({ page }) => {
  test.setTimeout(240_000);
  const check = async () => {
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  };
  for (const width of widths) {
    await setWidth(page, width);
    await open(page, "/subscriptions");
    await check();
    await open(page, boughtPath);
    await check();
    await open(page, clientPath);
    await check();
    await page.getByRole("button", { name: "Edit subscription" }).click();
    await page.getByRole("button", { name: "Add extra" }).click();
    await check();
    await page.keyboard.press("Escape");
    await open(page, "/clients/new");
    await page.getByLabel("They pay").selectOption("month");
    await page.getByRole("button", { name: "Add extra" }).click();
    await check();
  }
});
