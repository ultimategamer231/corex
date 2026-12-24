import { expect, type Page } from "@playwright/test";
import { open, PASSWORD } from "../church/helpers";

/** The church with three branches (packages/db/src/fixtures/church.ts). */
export const SCHEMA = "e2e_church_branches";

/** The head pastor and the treasurer have every branch; the others only their own. */
export type Person =
  | "admin"
  | "treasurer"
  | "secretary"
  | "usher"
  | "sinkor-pastor"
  | "sinkor-secretary"
  | "sinkor-treasurer";

export async function signInAs(page: Page, person: Person) {
  await open(page, "/login");
  await page.getByLabel("Email").fill(`${person}@${SCHEMA.replace(/_/g, "-")}.corex.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export const switcher = (page: Page) => page.getByRole("button", { name: /^Branch:/ });

export async function choose(page: Page, branch: string) {
  await switcher(page).click();
  await page.getByRole("menuitem", { name: branch }).click();
  await expect(switcher(page)).toHaveText(new RegExp(`${branch}$`));
}
