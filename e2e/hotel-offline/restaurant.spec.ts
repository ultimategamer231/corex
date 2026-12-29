// The restaurant and the housekeeper on the day the internet is away (HOT-21).
import { expect, type Page, test } from "@playwright/test";
import { secondLoads } from "../helpers";
import { look, unique } from "../hotel/helpers";
import { cut, everythingStored, kept, open, reconnect, signInAs } from "./helpers";

const add = async (page: Page, part: string, name: string, times = 1) => {
  await page.getByRole("button", { name: part, exact: true }).click();
  for (let i = 0; i < times; i++)
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
};

test("the restaurant goes on without internet", async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, "restaurant");
  await expect.poll(() => kept(page), { timeout: 15_000 }).toContain("Palm butter");
  // Last names of guests who may sign, and nothing else about anybody (HOT-10).
  expect(await kept(page)).toContain('"last_name":"Toe"');
  expect(await everythingStored(page)).not.toMatch(/Samuel|Daniel|Patience|\+2317700003/);
  await open(page, "/orders");
  await context.setOffline(true);
  await cut(page, context);
  await expect(page.getByText("Table 2", { exact: true })).toBeVisible();
  await look(page, testInfo, "offline-orders");

  // Cash at the table, with a paper.
  const table = `Table ${unique()}`;
  await page.getByRole("link", { name: "New bill" }).first().click();
  await page.getByLabel("Table").fill(table);
  await add(page, "Mains", "Palm butter");
  await add(page, "Beer and wine", "Club beer", 2);
  await look(page, testInfo, "offline-order");
  await page.getByLabel("Amount in US dollars").fill("20");
  await page.getByRole("button", { name: "Take the money" }).click();
  await expect(page.getByText(/the whole bill is paid at once: US\$23.00/)).toBeVisible();
  await page.getByLabel("Amount in US dollars").fill("23");
  await page.getByRole("button", { name: "Take the money" }).click();
  await expect(page.getByRole("heading", { level: 1, name: table })).toBeVisible();
  await expect(page.getByText("Paid in cash")).toBeVisible();
  await look(page, testInfo, "offline-order-paid");

  // More for a table that was open already, and all of it on a room.
  await page.getByRole("link", { name: "Restaurant bills" }).first().click();
  await page.getByRole("link", { name: /Table 2\b/ }).click();
  await add(page, "Desserts", "Fruit salad", 2);
  await page.getByText("On a room", { exact: true }).click();
  await page.getByRole("combobox", { name: /^Room/ }).selectOption({ label: "201, Toe" });
  await page.getByRole("button", { name: "Put US$42.00 on room 201" }).click();
  await expect(page.getByText("On the bill of room 201")).toBeVisible();

  // A bill that stays open.
  await page.getByRole("link", { name: "New bill" }).first().click();
  const later = `Table ${unique()}`;
  await page.getByLabel("Table").fill(later);
  await add(page, "Soft drinks", "Homemade ginger beer");
  await page.getByText("Later", { exact: true }).click();
  await page.getByRole("button", { name: "Keep the bill open" }).click();
  await expect(page.getByText("Kept. The bill stays open.")).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(later) })).toBeVisible();
  await page.getByRole("link", { name: "Menu", exact: true }).first().click();
  await expect(page.getByText("This page needs the internet")).toBeVisible();

  await reconnect(page, context);
  await open(page, "/orders");
  await expect(page.getByRole("link", { name: new RegExp(later) })).toBeVisible();
  await expect(page.getByText("Table 2", { exact: true })).toHaveCount(0);
  await open(page, "/orders?show=done");
  await expect(page.getByRole("link", { name: new RegExp(table) })).toContainText("Paid");
  await expect(page.getByRole("link", { name: /Table 2\b/ })).toContainText("Room 201");
});

test("the housekeeper writes down what was found", async ({ page, context }, testInfo) => {
  await signInAs(page, "housekeeper");
  await expect.poll(() => kept(page), { timeout: 15_000 }).toContain('"kind":"house"');
  await open(page, "/clean");
  await context.setOffline(true);
  await cut(page, context);
  const what = `Umbrella ${unique()}`;
  await page
    .getByRole("link", { name: /^(Lost and found|Found)/ })
    .first()
    .click();
  await page.getByRole("button", { name: "I found something" }).click();
  await page.getByLabel("Which place?").fill("Garden");
  await page.getByLabel("What did you find?").fill(what);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Garden: ${what}`)).toBeVisible();
  await look(page, testInfo, "offline-found");
  await reconnect(page, context);
  await open(page, "/found");
  await expect(page.getByText(what)).toBeVisible();
});

test("moving through the hotel loads every page once", async ({ page, context }) => {
  await signInAs(page, "manager");
  await open(page, "/rooms");
  const second = secondLoads(context);
  const menu = page.getByRole("navigation", { name: "Main" });
  for (const [name, path] of [
    ["Calendar", "/calendar"],
    ["Bookings", "/bookings"],
    ["Guests", "/guests"],
  ] as const) {
    await menu.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.waitForLoadState("networkidle");
  }
  expect(second).toEqual([]);
});
