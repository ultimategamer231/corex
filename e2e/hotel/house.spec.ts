// A guest through the house: walks in, is seen on the board, leaves, and the housekeeper gets
// the room on a phone.
import { expect, type Page, test } from "@playwright/test";
import { setWidth } from "../helpers";
import { open, signInAs, switchTo, unique } from "./helpers";

async function walkIn(page: Page, room: string): Promise<string> {
  const name = `Walk ${unique()}`;
  await open(page, "/walk-in");
  await page.getByText(`Room ${room}`, { exact: true }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Check in now" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return name;
}

/** From the check-out page: pays what is open, in cash, and comes back. */
async function payAll(page: Page) {
  const text = (await page.getByText(/is not paid\./).textContent()) ?? "";
  const amount = /US\$([\d.,]+)/.exec(text)?.[1] ?? "";
  await page.getByRole("link", { name: "Take a payment" }).click();
  await page.getByLabel("Amount in US dollars").fill(amount);
  await page.getByRole("button", { name: `Take US$${amount}` }).click();
  await expect(page.getByText(/^Payment R-\d+ is on the bill\.$/)).toBeVisible();
}

test("walk in, check out, clean", async ({ page }) => {
  await signInAs(page, "front-desk");
  await expect(page).toHaveURL(/\/today$/);
  const name = await walkIn(page, "302");
  await expect(page.getByText(`${name} is checked in. Room 302.`)).toBeVisible();
  await open(page, "/rooms?show=in");
  await expect(page.getByRole("link", { name: new RegExp(`302.*${name}`) })).toBeVisible();

  await page.getByRole("link", { name: new RegExp(`302.*${name}`) }).click();
  await page.getByRole("link", { name: `Check out ${name}` }).click();
  // The front desk cannot let anybody leave without paying (HOT-08).
  await expect(page.getByText(/is not paid\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check out" })).toHaveCount(0);
  await payAll(page);
  await page.getByRole("button", { name: "Check out", exact: true }).click();
  await expect(page.getByText("Has left").first()).toBeVisible();

  await switchTo(page, "housekeeper");
  await setWidth(page, 390);
  await expect(page).toHaveURL(/\/clean$/);
  // Nobody's name, anywhere on the page or in what the page received (HOT-10).
  expect(await page.content()).not.toContain(name);
  expect(await page.content()).not.toMatch(/Weah|Nimely|Toe/);
  await page.getByRole("button", { name: "Start room 302" }).click();
  await page.getByRole("button", { name: "It is clean room 302" }).click();
  await expect(page.getByRole("button", { name: /room 302$/ })).toHaveCount(0);

  // The night is still blocked until the front desk sells it again.
  await switchTo(page, "front-desk");
  await open(page, "/rooms");
  await page.getByRole("link", { name: /302/ }).click();
  await page.getByRole("button", { name: "Sell it tonight" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sell it tonight" }).click();
  await expect(page.getByText("Free", { exact: true })).toBeVisible();
});

test("a guest waits for a clean room, or moves to one", async ({ page }) => {
  await signInAs(page, "front-desk");
  await page.getByRole("link", { name: "Check in Emmanuel Brown" }).click();
  await expect(page.getByRole("button", { name: "Check in", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "It is clean room 202" }).click();
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByText("Emmanuel Brown is checked in. Room 202.")).toBeVisible();
});

test("a problem closes a room, and repairing opens it again", async ({ page }) => {
  await signInAs(page, "housekeeper");
  await open(page, "/repairs");
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByLabel("Where?").selectOption({ label: "Room 301" });
  const what = `Broken lock ${unique()}`;
  await page.getByLabel("What is wrong?").fill(what);
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await expect(page.getByText(what)).toBeVisible();
  await expect(page.getByRole("button", { name: /Close the room/ })).toHaveCount(0);

  await switchTo(page, "manager");
  await open(page, "/repairs");
  const item = page.getByRole("listitem").filter({ hasText: what });
  await item.getByRole("button", { name: /Close the room/ }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(item.getByText(/^Closed until/)).toBeVisible();
  await open(page, "/rooms?show=repair");
  await expect(page.getByRole("link", { name: /301.*Broken lock/ })).toBeVisible();
  await open(page, "/repairs");
  await item.getByRole("button", { name: /^Repaired/ }).click();
  await page.getByRole("button", { name: "It is repaired" }).click();
  await expect(item).toHaveCount(0);
});

test("the housekeeper and the restaurant cannot open the front desk", async ({ page }) => {
  for (const role of ["housekeeper", "restaurant"] as const) {
    await page.context().clearCookies();
    await signInAs(page, role);
    for (const path of ["/today", "/rooms", "/walk-in"]) {
      const response = await page.goto(path);
      expect(response?.status(), `${role} ${path}`).toBe(404);
    }
  }
});
