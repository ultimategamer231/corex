import { expect, type Page } from "@playwright/test";

/** Schema the Church app is built against for end-to-end tests (scripts/school-env.mjs). */
export const SCHEMA = "e2e_church";
export const PASSWORD = "Test@2026pass";

export type Role = "admin" | "pastor" | "secretary" | "treasurer" | "usher" | "dept-head";

/** Fixture sign-in for a role (packages/db/src/fixtures/church.ts). */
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
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Opens today's fixture service, also on a Sunday when there are two. */
export async function openDoor(page: Page, path = "/door") {
  await open(page, path);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  const choice = page.getByLabel("Service");
  if (await choice.isVisible()) await choice.selectOption({ label: "Prayer day, 12:00 am" });
}

let numbers = 0;
/** Different in every test and every run. */
export function unique(): string {
  numbers += 1;
  return `${Date.now()}${process.pid}${numbers}`.slice(-7);
}
