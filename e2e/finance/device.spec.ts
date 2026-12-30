// The books on a device, the thin line of block F4 (docs/finance-plan.md): an allowed device
// writes an expense and an invoice without internet, its own report counts them at once, and
// they reach the books once, in order, with the numbers of the device (FIN-18, FIN-38, FIN-39).
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  outboxItems,
  setWidth,
  widths,
} from "../helpers";
import { open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const cents = (text: string) => Number(text.replace(/[^\d]/g, "")) * (text.includes("-") ? -1 : 1);
async function profitOn(page: Page) {
  const row = page.getByRole("region", { name: "Profit and loss" }).getByRole("row").last();
  const name = await row.getByRole("cell").first().innerText();
  const amount = cents(await row.getByRole("cell").last().innerText());
  return name === "Loss" ? -amount : amount;
}

/** Other tests write in the same books meanwhile, so both sides are read until they agree. */
async function sameAsServer(page: Page) {
  const from = await page.getByLabel("From", { exact: true }).inputValue();
  const to = await page.getByLabel("To", { exact: true }).inputValue();
  const server = await page.context().newPage();
  await expect(async () => {
    await page.reload();
    for (const basis of ["paid", "billed"]) {
      await server.goto(`/reports/profit?period=own&from=${from}&to=${to}&basis=${basis}`);
      await page.getByLabel("Count sales").selectOption(basis);
      const here = Math.abs(await profitOn(page)) / 100;
      await expect(server.getByRole("row", { name: /^(Profit|Loss) / }).last()).toContainText(
        here.toLocaleString("en-US", { minimumFractionDigits: 2 }),
        { timeout: 1_000 },
      );
    }
  }).toPass({ timeout: 30_000 });
  await server.close();
  await page.getByLabel("Count sales").selectOption("billed");
}

/**
 * Playwright's switch does not always reach the service worker: the worker then calls itself
 * offline and still gets answers from the server. So its own way out is closed too.
 */
async function cutWorkers(page: Page, cut: boolean) {
  for (const worker of page.context().serviceWorkers())
    await worker.evaluate(async (cut) => {
      const scope = globalThis as unknown as {
        fetch?: typeof fetch;
        registration: ServiceWorkerRegistration;
      };
      if (cut) {
        scope.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
        await scope.registration.navigationPreload.disable();
      } else {
        delete scope.fetch;
        await scope.registration.navigationPreload.enable();
      }
    }, cut);
}

/** Without internet the device answers itself: the page has no menu of the server. */
async function openCut(page: Page) {
  // A worker that rested starts anew in between, so it is closed again before each try.
  await expect(async () => {
    await cutWorkers(page, true);
    await page.goto("/device");
    await expect(page.getByRole("heading", { level: 1, name: "On this device" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

test("a device goes on without internet and sends everything once", async ({ page, context }) => {
  test.setTimeout(90_000);
  await signInAs(page, "owner");
  await open(page, "/device");
  const name = `Shop phone ${Date.now().toString(36)}`;
  await page.getByLabel("Name of this device").fill(name);
  await page.getByRole("button", { name: "Keep the books on this device" }).click();
  await expect(page.getByText(/^The books as of/)).toBeVisible();
  // Its report is the one of the server, to the cent (FIN-39).
  await sameAsServer(page);
  const before = await profitOn(page);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await openCut(page);
  await expect.poll(() => profitOn(page)).toBe(before);

  const expense = page.getByRole("form", { name: "Write down an expense" });
  await expense.getByRole("button", { name: "Save" }).click();
  await expect(expense.getByText("Enter an amount above zero")).toBeVisible();
  await expense.getByLabel("Amount").fill("12.50");
  await expense.getByLabel("Paid from").selectOption({ label: "Cash box" });
  await expense.getByLabel("What for").selectOption({ label: "Transport and travel" });
  await expense.getByLabel("Note").fill(name);
  await expense.getByRole("button", { name: "Save" }).click();
  await expect(expense.getByText("Expense saved.")).toBeVisible();

  const invoice = page.getByRole("form", { name: "Make an invoice" });
  await invoice.getByLabel("Customer").selectOption({ index: 1 });
  await invoice.getByLabel("What was sold").fill("Rice, 25 kg");
  await invoice.getByLabel("Quantity").fill("1.5");
  await invoice.getByLabel("Price for one").fill("22.50");
  await invoice.getByRole("button", { name: "Make the invoice" }).click();
  const made = invoice.getByText(/^Invoice INV-[A-Z]+-000001 is made/);
  await expect(made).toBeVisible();
  const number = /INV-[A-Z]+-\d+/.exec(await made.innerText())?.[0] ?? "";

  // 33.75 sold, 12.50 spent. What waits is counted, also after the page was closed.
  expect(await profitOn(page)).toBe(before + 3_375 - 1_250);
  await openCut(page);
  const waiting = page.getByRole("region", { name: "Waiting for the internet" });
  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => profitOn(page)).toBe(before + 2_125);
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
  await expectNoSeriousA11yViolations(page);

  await cutWorkers(page, false);
  await context.setOffline(false);
  await expect.poll(() => outboxItems(page, "finance"), { timeout: 20_000 }).toHaveLength(0);
  await page.getByRole("button", { name: "Go on with internet" }).click();
  await expect(page.getByText(/^The books as of/)).toBeVisible();
  await sameAsServer(page);
  await open(page, "/transactions?type=expense");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(1);
  await open(page, "/invoices");
  await expect(page.getByRole("row", { name: new RegExp(number) })).toHaveCount(1);
});
