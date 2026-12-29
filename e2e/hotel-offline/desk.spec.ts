// The front desk on the day the internet is away (docs/hotel-plan.md, HOT-12, HOT-21, HOT-22).
import { expect, type Page, test } from "@playwright/test";
import { outboxItems, setWidth } from "../helpers";
import { look, unique } from "../hotel/helpers";
import { cut, everythingStored, kept, open, reconnect, seed, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const signOut = async (page: Page) => {
  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
};

/** The computer of the front desk, as one browser through all these tests. */
let desk: Page;
test.beforeAll(async ({ browser }, testInfo) => {
  // The tests build on each other, so a second try begins with a new hotel.
  if (testInfo.retry > 0) seed();
  desk = await (await browser.newContext()).newPage();
  desk.setDefaultTimeout(10_000);
});
test.afterAll(() => desk.context().close());

test("the Owner makes this computer a front desk computer", async ({ browser: _ }, testInfo) => {
  await signInAs(desk, "admin");
  await open(desk, "/settings?tab=computers");
  await expect(desk.getByText("There is none yet.")).toBeVisible();
  await desk.getByLabel("Name of this computer").fill("Front desk");
  await desk.getByRole("button", { name: "Make this a front desk computer" }).click();
  await expect(desk.getByText("This computer", { exact: true })).toBeVisible();
  await desk.getByLabel("Rooms for each computer").fill("2");
  await desk.getByRole("button", { name: "Save the rooms" }).click();
  await expect(desk.getByText("Saved. The computers follow")).toBeVisible();
  // The secret is not for scripts, and stays when somebody signs out.
  const cookie = (await desk.context().cookies()).find((c) => c.name === "corex-desk");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  await expect.poll(() => kept(desk)).toContain('"kept":["');
  await look(desk, testInfo, "settings-computers");

  await signOut(desk);
  expect(await kept(desk)).toBe("");
  expect((await desk.context().cookies()).some((c) => c.name === "corex-desk")).toBe(true);
});

test("a computer that is not at the front desk keeps nothing", async ({ page, context }) => {
  await signInAs(page, "front-desk");
  await open(page, "/today");
  await page
    .waitForResponse((r) => r.url().endsWith("/api/desk"), { timeout: 5000 })
    .catch(() => null);
  expect(await kept(page)).toBe("");
  await context.setOffline(true);
  // The page stays as it is; another page says what to do.
  await expect(page.getByRole("button", { name: "Go on without internet" })).toHaveCount(0);
  await page.goto("/rooms");
  await expect(page.getByRole("heading", { level: 1, name: "You are offline" })).toBeVisible();
});

const name = `Walk ${unique()}`;
let walkInRoom = "";

test("a whole day at the desk without internet", async ({ browser: _ }, testInfo) => {
  test.setTimeout(150_000);
  const context = desk.context();
  await signInAs(desk, "front-desk");
  await expect.poll(() => kept(desk), { timeout: 15_000 }).toContain("Patience Nimely");
  await open(desk, "/rooms");
  await context.setOffline(true);
  await expect(desk.getByText(/^No internet since/)).toBeVisible();
  // A form of the page that needs the server says so, and loses nothing.
  await cut(desk, context);
  await expect(desk.getByRole("heading", { level: 1, name: "Room board" })).toBeVisible();
  await look(desk, testInfo, "offline-board");

  // Somebody loads the page again, or opens a bookmark.
  await desk.goto("/today");
  await expect(desk.getByRole("heading", { level: 1, name: "Front desk" })).toBeVisible();
  await look(desk, testInfo, "offline-today");

  // Check-in of a guest with a booking.
  await desk.getByRole("link", { name: "Check in Patience Nimely" }).first().click();
  await expect(desk.getByRole("heading", { name: "Check in Patience Nimely" })).toBeVisible();
  await desk.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(desk.getByText("Patience Nimely is checked in.")).toBeVisible();

  // Cash, with a receipt of this computer.
  await desk.getByRole("link", { name: "Take a payment" }).click();
  await desk.getByLabel("Amount in US dollars").fill("45");
  await look(desk, testInfo, "offline-pay");
  await desk.getByRole("button", { name: /^Take / }).click();
  await expect(desk.getByRole("heading", { level: 1, name: "Receipt D1-0001" })).toBeVisible();
  await look(desk, testInfo, "offline-receipt");
  await desk.getByRole("link", { name: "Bill", exact: true }).first().click();
  await expect(desk.getByRole("link", { name: "D1-0001" })).toBeVisible();

  // An extra on a bill.
  await desk.getByRole("button", { name: "Add an extra" }).click();
  await desk.getByLabel("What").selectOption({ label: "Breakfast, US$8.00" });
  await desk.getByRole("button", { name: "Put it on the bill" }).click();
  await expect(desk.getByRole("cell", { name: "Breakfast" })).toBeVisible();
  await look(desk, testInfo, "offline-stay");

  // A guest at the door gets a room that is kept for this computer.
  await setWidth(desk, 1440);
  await desk.getByRole("link", { name: "Room board" }).first().click();
  await desk.getByRole("link", { name: "Walk-in guest" }).first().click();
  const rooms = desk.getByRole("radio");
  await expect(rooms).toHaveCount(2);
  const card = desk.locator("label:has(input[type=radio])").first();
  walkInRoom = (await card.locator("span").first().textContent()) ?? "";
  await card.click();
  await desk.getByLabel("Name").fill(name);
  await look(desk, testInfo, "offline-walk-in");
  await desk.getByRole("button", { name: "Check in and take the money" }).click();
  await expect(desk.getByRole("heading", { level: 1, name: "Receipt D1-0002" })).toBeVisible();
  await expect(desk.getByText(name)).toBeVisible();
  await desk.goto("/walk-in");
  await expect(desk.getByRole("radio")).toHaveCount(1);

  // Check-out opens when all is paid.
  await desk.goto("/today");
  await desk.getByRole("link", { name: "Check out Daniel Weah" }).first().click();
  await expect(desk.getByRole("heading", { name: "Check out Daniel Weah" })).toBeVisible();
  const late = desk.getByRole("button", { name: /^Add US\$.* to the bill$/ });
  if (await late.isVisible()) {
    await late.click();
    await expect(late).toBeHidden();
  }
  await expect(desk.getByRole("button", { name: "Check out", exact: true })).toHaveCount(0);
  await look(desk, testInfo, "offline-check-out");
  await desk.getByRole("link", { name: "Take a payment" }).click();
  const owed = /US\$([\d.,]+)/.exec((await desk.locator("main").textContent()) ?? "")?.[1] ?? "";
  await desk.getByLabel("Amount in US dollars").fill(owed);
  await desk.getByRole("button", { name: `Take US$${owed}` }).click();
  await expect(desk.getByRole("heading", { level: 1, name: "Receipt D1-0003" })).toBeVisible();
  await desk.getByRole("link", { name: "Go on with the check-out" }).click();
  await desk.getByRole("button", { name: "Check out", exact: true }).click();
  await expect(desk.getByText("Checked out. The room is on the list to clean.")).toBeVisible();

  // The room is cleaned, and a problem is written down.
  await desk.goto("/clean");
  await desk.getByRole("button", { name: "Start room 202" }).click();
  await desk.getByRole("button", { name: "It is clean room 202" }).click();
  await expect(desk.getByRole("button", { name: /room 202$/ })).toHaveCount(0);

  // A booking for later is not promised to anybody.
  await desk.goto("/bookings/new");
  await expect(desk.getByText("Not confirmed yet.")).toBeVisible();
  await desk.getByLabel("Name").fill(`Later ${name}`);
  await desk.getByLabel("Arrives").fill(dayFromNow(9));
  await desk.getByLabel("Leaves").fill(dayFromNow(11));
  await look(desk, testInfo, "offline-booking");
  await desk.getByRole("button", { name: "Write it down" }).click();
  await expect(desk.getByText(/^Written down\./)).toBeVisible();

  await desk.goto("/calendar");
  await expect(desk.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
  await look(desk, testInfo, "offline-calendar");
  await desk.goto("/bills");
  await look(desk, testInfo, "offline-bills");
  await desk.goto("/close");
  await look(desk, testInfo, "offline-count");
  await desk.goto("/expenses");
  await expect(desk.getByText("This page needs the internet")).toBeVisible();

  expect((await outboxItems(desk, "hotel")).length).toBeGreaterThanOrEqual(8);
});

const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("what changed meanwhile goes to the Manager, everything else is in the system", async ({
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  // The Manager, somewhere with internet, cancels a guest of today.
  const context = await browser.newContext();
  const manager = await context.newPage();
  await signInAs(manager, "manager");
  await open(manager, "/bookings?q=Emmanuel");
  await manager
    .getByRole("link", { name: /Emmanuel Brown/ })
    .first()
    .click();
  await manager.getByRole("button", { name: "Cancel the booking" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByRole("textbox").first().fill("Called, does not come");
  await dialog
    .getByRole("button", { name: /^Cancel/ })
    .last()
    .click();
  await expect(dialog).toBeHidden();

  // He comes all the same, and the front desk knows nothing.
  await desk.goto("/today");
  await desk.getByRole("link", { name: "Check in Emmanuel Brown" }).first().click();
  await desk.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(desk.getByText("Emmanuel Brown is checked in.")).toBeVisible();

  await reconnect(desk, desk.context());
  await expect(desk.getByText(/^No internet since/)).toHaveCount(0, { timeout: 30_000 });
  await open(desk, "/today");
  await expect(desk.getByText(/1 record from the time without internet waits/)).toBeVisible();
  await open(desk, "/rooms?show=in");
  await expect(
    desk.getByRole("link", { name: new RegExp(`${walkInRoom}.*${name}`) }),
  ).toBeVisible();
  await expect(desk.getByRole("link", { name: /102.*Patience Nimely/ })).toBeVisible();
  await expect(desk.getByRole("link", { name: /101.*Daniel Weah/ })).toHaveCount(0);
  // The receipts have the numbers that the guests have on paper.
  for (const [guest, receipt] of [
    ["Patience Nimely", "D1-0001"],
    [name, "D1-0002"],
  ] as const) {
    await open(desk, "/bills");
    await desk.getByRole("link", { name: guest }).first().click();
    await expect(desk.getByText(receipt).filter({ visible: true }).first()).toBeVisible();
  }
  // A room was free, so the booking is there now.
  await open(desk, `/bookings?q=${encodeURIComponent(`Later ${name}`)}`);
  await expect(desk.getByRole("link", { name: `Later ${name}` }).first()).toBeVisible();

  await open(manager, "/attention");
  await expect(manager.getByText("Emmanuel Brown checked in")).toBeVisible();
  await look(manager, testInfo, "attention");
  await manager.getByRole("button", { name: "I have looked at it" }).click();
  await expect(manager.getByText("Nothing needs you")).toBeVisible();
  await expect(manager.getByText("Emmanuel Brown checked in")).toBeVisible();
  await context.close();
});

test("work that is not sent survives signing out", async ({ browser: _ }) => {
  const context = desk.context();
  await open(desk, "/rooms");
  await cut(desk, context);
  await desk.goto("/clean");
  await desk.getByRole("button", { name: "Start room 101" }).click();
  await desk.getByRole("button", { name: "It is clean room 101" }).click();
  await expect(desk.getByRole("button", { name: /room 101$/ })).toHaveCount(0);
  // The internet is back, but the server does not take the work.
  await context.route("**/api/desk/entries", (route) => route.abort());
  await context.setOffline(false);
  await expect(desk.getByText("The internet is back")).toBeVisible({ timeout: 30_000 });
  await desk.goto("/today");
  desk.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("2 records are not sent yet");
    void dialog.accept();
  });
  await signOut(desk);
  expect(await kept(desk)).toBe("");
  // Nothing about a guest is left on this computer.
  const stored = await everythingStored(desk);
  expect(stored).not.toMatch(/Nimely|Weah|Brown/);
  expect(await outboxItems(desk, "hotel")).toHaveLength(2);

  await context.unroute("**/api/desk/entries");
  await signInAs(desk, "front-desk");
  await expect.poll(() => outboxItems(desk, "hotel"), { timeout: 30_000 }).toHaveLength(0);
});

test("the phone of a housekeeper keeps rooms and no names", async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, "housekeeper");
  await expect.poll(() => kept(page), { timeout: 15_000 }).toContain('"kind":"house"');
  await cut(page, context);
  await expect(page.getByRole("heading", { level: 1, name: "Rooms to clean" })).toBeVisible();
  await page.getByRole("button", { name: "Start room 103" }).click();
  await page.getByRole("button", { name: "It is clean room 103" }).click();
  await expect(page.getByRole("button", { name: /room 103$/ })).toHaveCount(0);
  await look(page, testInfo, "offline-clean");
  await page.goto("/bills");
  await expect(page.getByText("This page needs the internet")).toBeVisible();
  // Nobody's name is anywhere on this phone (HOT-10, HOT-22).
  expect(await everythingStored(page)).not.toMatch(
    /Nimely|Weah|Samuel|Kebbeh|Varnie|Brown|Linda|Walk|US\$/,
  );
  await reconnect(page, context);
});
