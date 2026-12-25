// The restaurant: a bill for a table, paid there or put on a room; the menu; and what belongs
// to the house besides rooms: lost and found, and who repairs something and what it costs.
import { expect, type Page, test } from "@playwright/test";
import { setWidth } from "../helpers";
import { look, lookAtForms, open, signInAs, switchTo, unique } from "./helpers";

const add = async (page: Page, part: string, name: string, times = 1) => {
  await page.getByRole("button", { name: part, exact: true }).click();
  for (let i = 0; i < times; i++)
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
};
const bill = (page: Page) => page.getByRole("region", { name: "This bill" });
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

test("food goes on the room of a guest who may sign", async ({ page }, testInfo) => {
  await signInAs(page, "restaurant");
  await expect(page).toHaveURL(/\/orders\/new$/);
  await add(page, "Mains", "Grilled snapper and plantain", 2);
  await add(page, "Starters", "Goat pepper soup");
  await add(page, "Beer and wine", "Club beer", 4);
  await page.getByRole("button", { name: "One Club beer less" }).click();
  await add(page, "Soft drinks", "Homemade ginger beer");
  await page.getByRole("button", { name: "Mains", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Jollof rice with beef/ })).toBeDisabled();
  await expect(bill(page).getByText("US$58.00", { exact: true })).toBeVisible();
  const table = `Table ${unique()}`;
  await page.getByLabel("Table").fill(table);
  await page.getByText("On a room", { exact: true }).click();
  await expect(page.getByRole("button", { name: /^Put US\$58.00 on/ })).toBeDisabled();
  // Last names only, and only of guests who are here (HOT-10).
  expect(await page.content()).not.toMatch(/Daniel|Samuel|Patience/);
  await page.getByRole("combobox", { name: /^Room/ }).selectOption({ label: "201, Toe" });
  await expect(page.getByText("Ask the guest for the last name: Toe")).toBeVisible();
  await look(page, testInfo, "order");
  await page.getByRole("button", { name: "Put US$58.00 on room 201" }).click();
  await expect(page.getByText("It is on the bill of room 201.")).toBeVisible();
  await expect(h1(page, table)).toBeVisible();
  await look(page, testInfo, "order-on-room");

  // The front desk has it on the bill, and can say that a guest pays at the table.
  await switchTo(page, "front-desk");
  await open(page, "/bills");
  await page.getByRole("link", { name: "Samuel Toe" }).click();
  await expect(page.getByRole("cell", { name: /2 x Grilled snapper/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open booking" }).click();
  const sign = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: /^Change how the guest pays/ }).click();
  await sign("Pays at the table").click();
  await expect(page.getByText("pays at the table")).toBeVisible();
  await switchTo(page, "restaurant");
  await page.getByText("On a room", { exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: /^Room/ }).or(page.getByText("Nobody who may sign")),
  ).toBeVisible();
  await expect(page.getByRole("option", { name: "201, Toe" })).toHaveCount(0);
  await switchTo(page, "front-desk");
  await open(page, "/bills");
  await page.getByRole("link", { name: "Samuel Toe" }).click();
  await page.getByRole("link", { name: "Open booking" }).click();
  await page.getByRole("button", { name: /^Change how the guest pays/ }).click();
  await sign("Allow it").click();
  await expect(page.getByText("may put it on the room")).toBeVisible();
});

test("a table orders twice and pays in two parts", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "restaurant");
  const table = `Table ${unique()}`;
  await page.getByLabel("Table").fill(table);
  await add(page, "Beer and wine", "Club beer", 2);
  await add(page, "Desserts", "Fruit salad");
  await page.getByText("Later", { exact: true }).click();
  await page.getByRole("button", { name: "Keep the bill open" }).click();
  await expect(page.getByText("Saved. The bill stays open.")).toBeVisible();

  await open(page, "/orders");
  await look(page, testInfo, "orders");
  await page.getByRole("link", { name: new RegExp(table) }).click();
  await add(page, "Starters", "Fried plantain", 2);
  await expect(bill(page).getByText("US$21.00", { exact: true })).toBeVisible();
  // Something on it was a mistake: it goes off with a reason, and the rest is not sent with it.
  await page.getByRole("button", { name: "Take off Club beer" }).click();
  await page.getByLabel("Why?").fill("Wrong table");
  await page.getByRole("button", { name: "Take it off" }).click();
  await expect(bill(page).getByText("Club beer")).toHaveCount(0);
  await expect(bill(page).getByText("2 at US$4.00, new")).toBeVisible();
  await expect(h1(page, table)).toBeVisible();
  await add(page, "Mains", "Palm butter");
  await page.getByText("Pay now", { exact: true }).click();
  await page.getByText("Liberian dollars", { exact: true }).click();
  await expect(page.getByLabel("Amount in Liberian dollars")).toHaveValue("5320");
  await page.getByLabel("Amount in Liberian dollars").fill("950");
  await expect(page.getByText("A part. L$4,370.00 stay open")).toBeVisible();
  await page.getByRole("button", { name: "Take the money" }).click();
  await expect(page.getByText(/L\$950.00 received. US\$23.00 are still to pay/)).toBeVisible();
  await look(page, testInfo, "order-part");

  await page.getByText("Mobile money", { exact: true }).click();
  const code = `MM${unique()}`;
  await page.getByLabel("Number in the money message").fill(code);
  await expect(page.getByLabel("I have seen the money")).toHaveCount(0);
  await page.getByRole("button", { name: "Take the money" }).click();
  await expect(page.getByText(/written down. The front desk looks for it/)).toBeVisible();
  const paper = await page.request.get(`${page.url().split("?")[0]}/pdf`);
  expect(paper.headers()["content-type"]).toBe("application/pdf");
  await open(page, "/orders?show=done");
  await expect(page.getByRole("link", { name: new RegExp(table) })).toContainText("Paid");

  // Somebody with the account looks for the money, and the Manager sees what was taken off.
  await switchTo(page, "front-desk");
  await open(page, "/bills");
  await page.getByRole("button", { name: `It is there ${code}` }).click();
  await expect(page.getByText(code)).toHaveCount(0);
  await open(page, "/bills?show=all");
  await page.getByRole("link", { name: table }).click();
  await expect(h1(page, `Bill of ${table}`)).toBeVisible();
  await look(page, testInfo, "bill-restaurant");
  await switchTo(page, "manager");
  await open(page, "/orders?show=done");
  await expect(page.getByText("Wrong table").first()).toBeVisible();
  await look(page, testInfo, "orders-done");
});

test("the Owner writes the menu, the restaurant says what is sold out", async ({
  page,
}, testInfo) => {
  await signInAs(page, "admin");
  await open(page, "/menu");
  const dish = `Okra soup ${unique()}`;
  await page.getByRole("button", { name: "Add to the menu" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(dish);
  await page.getByLabel("Price").fill("11.5");
  await page.getByLabel("Part of the menu").selectOption({ label: "Starters" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByText(dish).first()).toBeVisible();
  await look(page, testInfo, "menu");
  await lookAtForms(page, testInfo, ["Add to the menu"]);

  for (const role of ["manager", "restaurant"] as const) {
    await switchTo(page, role);
    await open(page, "/menu");
    await expect(page.getByRole("button", { name: /^Sold out/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Change|Remove|Add)/ })).toHaveCount(0);
  }
  await page.getByRole("button", { name: `Sold out ${dish}` }).click();
  await expect(page.getByRole("button", { name: `There is more ${dish}` })).toBeVisible();
  await open(page, "/orders/new");
  await page.getByRole("button", { name: "Starters", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(dish) })).toBeDisabled();

  await switchTo(page, "admin");
  await open(page, "/menu");
  await page.getByRole("button", { name: `Remove ${dish}` }).click();
  await page.getByRole("button", { name: "Take it off" }).click();
  await expect(page.getByText(dish)).toHaveCount(0);
});

test("the restaurant is for the restaurant and the office", async ({ page }) => {
  for (const role of ["front-desk", "housekeeper"] as const) {
    await page.context().clearCookies();
    await signInAs(page, role);
    for (const path of ["/orders", "/orders/new", "/menu"])
      expect((await page.goto(path))?.status(), `${role} ${path}`).toBe(404);
  }
  await switchTo(page, "restaurant");
  for (const path of ["/found", "/repairs", "/bills", "/guests", "/bookings"])
    expect((await page.goto(path))?.status(), path).toBe(404);
});

test("something a guest left finds its owner", async ({ page }, testInfo) => {
  await signInAs(page, "housekeeper");
  await setWidth(page, 390);
  await open(page, "/found");
  const what = `Blue scarf ${unique()}`;
  await page.getByRole("button", { name: "I found something" }).click();
  await page.getByLabel("Where?").selectOption({ label: "Room 201" });
  await page.getByLabel("What did you find?").fill(what);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(what)).toBeVisible();
  // The housekeeper never reads whose room it was (HOT-10).
  expect(await page.content()).not.toMatch(/Toe|Weah/);
  await expect(page.getByRole("button", { name: /^Give back/ })).toHaveCount(0);
  await look(page, testInfo, "found-housekeeper");

  await switchTo(page, "front-desk");
  await open(page, "/found");
  const item = page.getByRole("listitem").filter({ hasText: what });
  await expect(item.getByRole("link", { name: "Samuel Toe" })).toBeVisible();
  await expect(item.getByRole("button", { name: /^Nobody came/ })).toHaveCount(0);
  await item.getByRole("button", { name: /^Where it is/ }).click();
  await page.getByLabel("Place").fill("The safe");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(item.getByText("It is here: The safe")).toBeVisible();
  await look(page, testInfo, "found");
  await item.getByRole("button", { name: /^Give back/ }).click();
  await expect(page.getByLabel("Guest", { exact: true })).toHaveValue(/.+/);
  await page.getByRole("button", { name: "It is given back" }).click();
  await expect(page.getByText(what)).toHaveCount(0);
  await open(page, "/found?show=done");
  await expect(page.getByText("Back with Samuel Toe").first()).toBeVisible();
});

test("a repair has somebody who does it, and a cost", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  await open(page, "/repairs");
  const what = `Pump makes noise ${unique()}`;
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByLabel("Which place?").fill("Water pump");
  await page.getByLabel("What is wrong?").fill(what);
  await page.getByRole("button", { name: "Report", exact: true }).click();
  const item = page.getByRole("listitem").filter({ hasText: what });
  await item.getByRole("button", { name: /^Who fixes it/ }).click();
  await page.getByLabel("Name and phone number").fill("Sam the plumber");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(item.getByText("Sam the plumber")).toBeVisible();
  await item.getByRole("button", { name: /^Ask for money/ }).click();
  await expect(page.getByLabel("What for?")).toHaveValue(`Water pump: ${what}`);
  await page.getByLabel("Amount").fill("35");
  await page.getByLabel("Paid from").selectOption({ label: "Bank" });
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  // What it costs is for the office.
  await expect(page.getByText(/^Paid until now/)).toHaveCount(0);

  await switchTo(page, "manager");
  await open(page, "/expenses");
  const asked = page.getByRole("listitem").filter({ hasText: what });
  await asked.getByRole("button", { name: /^Approve/ }).click();
  await expect(asked.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await asked.getByRole("button", { name: /^(It is paid|Paid|Pay)/ }).click();
  await expect(page.getByRole("row").filter({ hasText: what })).toBeVisible();
  await open(page, "/repairs");
  await expect(item.getByText(/Paid until now: US\$35.00/)).toBeVisible();
  await look(page, testInfo, "repairs-costs");
});
