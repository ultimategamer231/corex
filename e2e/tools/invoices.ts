import { expect, type Page } from "@playwright/test";

export const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).click();
export const title = (page: Page, name: string) =>
  expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();

export type Line = [name: string, quantity: string, price: string];
export const uniforms: Line[] = [
  ["School uniform, sizes 8 to 12", "40", "12.50"],
  ["PE shirt with printed logo", "40", "4.75"],
  ["Name tag, sewn on", "80", "0.35"],
];

/** Fills one item. A phone shows one open item, a computer a table. */
export async function item(page: Page, i: number, [name, quantity, price]: Line) {
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  await page.getByLabel(`Item ${i + 1}`, { exact: true }).fill(name);
  await page.getByLabel(wide ? `Quantity of item ${i + 1}` : "Quantity").fill(quantity);
  await page.getByLabel(wide ? `Price of item ${i + 1}` : /^Price/).fill(price);
}

export async function business(page: Page, name = "Golden Thread Tailoring") {
  await page.getByLabel("Name", { exact: true }).first().fill(name);
  await page.getByLabel("Phone (optional)", { exact: true }).fill("+231 77 000 0118");
  await page.getByLabel("Address (optional)", { exact: true }).fill("12 Palm Grove Lane, Monrovia");
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Change", exact: true })).toBeVisible();
}

/** An invoice as in the approved picture: US$697.10, of which US$397.10 is still to pay. */
export async function fillInvoice(page: Page, { customer = "Riverside Learning Center" } = {}) {
  await page.goto("/invoices");
  await title(page, "Make an invoice");
  await business(page);
  await page.getByLabel("Name", { exact: true }).fill(customer);
  await page
    .getByLabel("Address or phone (optional)")
    .fill("Mrs. Hawa Kollie, Front Office\nPaynesville");
  for (const [i, line] of uniforms.entries()) {
    if (i > 0) await press(page, "Add an item");
    await item(page, i, line);
  }
  for (const [name, value] of [
    ["Discount", "5"],
    ["Delivery", "15"],
    ["Deposit received", "300"],
  ] as const) {
    const row = page.getByRole("button", { name: new RegExp(`^${name}`) });
    if (await row.isVisible()) await row.click();
    await page.getByLabel(new RegExp(`^${name} \\(`)).fill(value);
  }
}

/** Goes on to the finished paper. */
export async function finish(page: Page, kind: "invoice" | "receipt" = "invoice") {
  await page
    .getByRole("button", { name: /^(Preview|Preview the receipt|Next: download or send)$/ })
    .filter({ visible: true })
    .click();
  await title(page, `Check your ${kind}`);
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
}

export const rows = (page: Page) =>
  page.getByRole("list", { name: "Invoices and receipts" }).getByRole("listitem");
