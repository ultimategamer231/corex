import { expect, type Page } from "@playwright/test";

/** Schema the Clinic app is built against for end-to-end tests (scripts/school-env.mjs). */
export const SCHEMA = "e2e_clinic";
export const PASSWORD = "Test@2026pass";

export type Role =
  "admin" | "clinician" | "nurse" | "receptionist" | "lab" | "pharmacist" | "cashier";

/** The dashboard's heading. */
export const HOME = /^Good (morning|afternoon|evening), /;

/** Fixture sign-in for a role (packages/db/src/fixtures/clinic.ts). */
export function emailFor(role: Role): string {
  return `${role}@${SCHEMA.replace(/_/g, "-")}.corex.test`;
}

/** Navigates and waits until the page is interactive (forms are hydrated). */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

export async function signInAs(page: Page, role: Role) {
  await open(page, "/login");
  await page.getByLabel("Email").fill(emailFor(role));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signing in can take a few seconds while other tests load the server.
  await expect(page.getByRole("heading", { level: 1, name: HOME })).toBeVisible({
    timeout: 15_000,
  });
}

/** Opens a confirmation dialog, fills an optional reason and confirms. */
export async function confirm(page: Page, trigger: string, confirmLabel: string, reason?: string) {
  await page.getByRole("button", { name: trigger, exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  if (reason !== undefined) await dialog.getByLabel(/Reason/).fill(reason);
  await dialog.getByRole("button", { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}
