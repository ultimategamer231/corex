import { expect, type Page } from "@playwright/test";

/** Schema the Finance app is built against for end-to-end tests (scripts/school-env.mjs). */
export const SCHEMA = "e2e_finance";
export const PASSWORD = "Test@2026pass";

export type Role = "owner" | "accountant" | "staff";

/** Fixture sign-in for a role (packages/db/src/fixtures/finance.ts). */
export function emailFor(role: Role, schema = SCHEMA): string {
  return `${role}@${schema.replace(/_/g, "-")}.corex.test`;
}

/** Navigates and waits until the page is interactive (forms are hydrated). */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

export async function signInAs(
  page: Page,
  role: Role,
  {
    schema = SCHEMA,
    first = /^(Good |The books)/,
  }: { schema?: string; /** Heading of the first page. */ first?: string | RegExp } = {},
) {
  await open(page, "/login");
  await page.getByLabel("Email").fill(emailFor(role, schema));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signing in can take a few seconds while other tests load the server.
  await expect(page.getByRole("heading", { level: 1, name: first })).toBeVisible({
    timeout: 15_000,
  });
}

/** Opens a confirmation dialog, fills an optional reason and confirms. */
export async function confirm(page: Page, trigger: string, confirmLabel: string, reason?: string) {
  await page.getByRole("button", { name: trigger, exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (reason !== undefined) await dialog.getByLabel(/Reason|Why/).fill(reason);
  await dialog.getByRole("button", { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Another test adds a tax at the same time, and a new line has it when there is one. */
export async function withoutTax(page: Page, line = 1) {
  const tax = page.getByLabel(`Tax, line ${line}`);
  if (await tax.isVisible()) await tax.selectOption({ label: "No tax" });
}
