import { expect, type Locator, type Page } from "@playwright/test";
import jsQR from "jsqr";

/** Schema the Loyalty app is built against for end-to-end tests (scripts/school-env.mjs). */
export const SCHEMA = "e2e_loyalty";
export const PASSWORD = "Test@2026pass";

export type Role = "owner" | "manager" | "waiter";

/** Fixture sign-in for a role (packages/db/src/fixtures/loyalty.ts). */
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

/** Opens a confirmation dialog, fills an optional reason and confirms. */
export async function confirm(page: Page, trigger: string, confirmLabel: string, reason?: string) {
  await page.getByRole("button", { name: trigger, exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (reason !== undefined) await dialog.getByLabel(/Reason/).fill(reason);
  await dialog.getByRole("button", { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

let numbers = 0;
/** A phone number no other test uses. */
export function newPhone(): string {
  numbers += 1;
  const tail = `${Date.now()}${process.pid}${numbers}`.slice(-7);
  return `088${tail}`;
}

/** Joins as a new guest and returns the code on the card. */
export async function joinAsGuest(page: Page, name: string, path = "/t/table01"): Promise<string> {
  await open(page, path);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Phone number").fill(newPhone());
  await page.getByRole("button", { name: "Get my stamp card" }).click();
  await expect(page).toHaveURL(/\/me/, { timeout: 15_000 });
  return guestCode(page);
}

export async function guestCode(page: Page): Promise<string> {
  const text = await page.getByRole("region", { name: "Your code" }).innerText();
  const code = /[A-Z]{2}-[A-Z0-9]{4,6}/.exec(text)?.[0];
  if (!code) throw new Error(`No code in: ${text}`);
  return code;
}

/** Finds a guest at the counter by code or phone number. */
export async function find(page: Page, text: string) {
  await page.getByLabel(/code or phone number/).fill(text);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page.getByRole("region", { name: "Guest" })).toBeVisible();
}

/** Adds a stamp for a guest, signed in as staff. */
export async function stamp(page: Page, code: string) {
  await open(page, "/stamp");
  await find(page, code);
  await page.getByLabel(/Bill amount/).fill("18");
  await page.getByRole("button", { name: "Add the stamp" }).click();
  await expect(page.getByRole("status").filter({ hasText: /stamp/ }).first()).toBeVisible();
}

/** What a QR code on the screen says, read from a picture of it as a phone would. */
export async function readQr(image: Locator): Promise<string> {
  await image.scrollIntoViewIfNeeded();
  const shot = (await image.screenshot()).toString("base64");
  const pixels = await image.page().evaluate(async (data) => {
    const picture = new Image();
    picture.src = data;
    await picture.decode();
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const context = canvas.getContext("2d");
    context?.drawImage(picture, 0, 0);
    const read = context?.getImageData(0, 0, picture.width, picture.height);
    return { data: [...(read?.data ?? [])], width: picture.width, height: picture.height };
  }, `data:image/png;base64,${shot}`);
  return jsQR(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)?.data ?? "";
}
