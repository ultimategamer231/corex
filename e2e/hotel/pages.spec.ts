// Every Hotel screen: accessibility, layout and touch targets at every width.
import { expect, type Page, test } from "@playwright/test";
import { saveScreenshot, setWidth } from "../helpers";
import { check, look, lookAtForms, open, type Role, signInAs } from "./helpers";

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "manager", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "front-desk", path: "/close", heading: "Closing the day" },
  { role: "manager", path: "/expenses", heading: "Expenses" },
  { role: "admin", path: "/prices", heading: "Rooms and prices" },
  { role: "front-desk", path: "/today", heading: "Front desk" },
  { role: "front-desk", path: "/rooms", heading: "Room board" },
  { role: "front-desk", path: "/rooms?look=list", heading: "Room board" },
  { role: "front-desk", path: "/walk-in", heading: "Walk-in guest" },
  { role: "front-desk", path: "/companies", heading: "Companies" },
  { role: "manager", path: "/companies", heading: "Companies" },
  { role: "manager", path: "/repairs", heading: "Repairs" },
  { role: "housekeeper", path: "/clean", heading: "Rooms to clean" },
  { role: "housekeeper", path: "/repairs", heading: "Repairs" },
  { role: "front-desk", path: "/calendar", heading: "Calendar" },
  { role: "front-desk", path: "/calendar?days=28", heading: "Calendar" },
  { role: "front-desk", path: "/bookings", heading: "Bookings" },
  { role: "front-desk", path: "/bookings?show=waiting", heading: "Bookings" },
  { role: "front-desk", path: "/bookings/new", heading: "New booking" },
  { role: "front-desk", path: "/bills", heading: "Bills" },
  { role: "manager", path: "/bills?show=all", heading: "Bills" },
  { role: "manager", path: "/refunds", heading: "Refunds and discounts" },
  { role: "front-desk", path: "/guests", heading: "Guests" },
  { role: "manager", path: "/prices", heading: "Rooms and prices" },
  { role: "manager", path: "/halls", heading: "Halls and events" },
  { role: "admin", path: "/settings", heading: "Settings" },
  { role: "admin", path: "/settings?tab=features", heading: "Settings" },
  { role: "admin", path: "/settings?tab=times", heading: "Settings" },
  { role: "admin", path: "/settings?tab=users", heading: "Settings" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    await open(page, screen.path);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
    await look(page, testInfo, `${screen.role}${screen.path.replace(/[/?=]+/g, "-")}`);
  });
}

test("the forms of rooms and prices are accessible and fit", async ({ page }, testInfo) => {
  await signInAs(page, "admin");
  await open(page, "/prices");
  await lookAtForms(page, testInfo, [
    "Add a room type",
    "Add rooms",
    "Change Standard",
    "Add a season",
    "Change room 101",
    "Add an extra",
  ]);
});

/** The first booking of a guest of the fixture. */
async function openBooking(page: Page, guest: string) {
  await open(page, `/bookings?q=${encodeURIComponent(guest)}`);
  await page.getByRole("link", { name: guest }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: guest })).toBeVisible();
}

test("a booking, its forms and its guest are accessible and fit", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  await openBooking(page, "Kebbeh Varnie");
  await look(page, testInfo, "booking");
  await lookAtForms(page, testInfo, [
    /Change days/,
    /^Move/,
    /Who sleeps here/,
    /Cancel this room/,
    "Add a room",
    "Cancel the booking",
    "Change details",
  ]);
  await page.getByRole("link", { name: "Open guest" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kebbeh Varnie" })).toBeVisible();
  await look(page, testInfo, "guest");
});

test("a stay in the calendar opens beside it", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  await setWidth(page, 1440);
  await open(page, "/calendar");
  await page
    .getByRole("button", { name: /Kebbeh Varnie/ })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: "Kebbeh Varnie" })).toBeVisible();
  await check(page);
  await saveScreenshot(page, testInfo, "hotel-calendar-open-1440");
  await page.getByRole("link", { name: /Open booking/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kebbeh Varnie" })).toBeVisible();
});

test("a room, checking in and the forms of the house are accessible and fit", async ({
  page,
}, testInfo) => {
  await signInAs(page, "manager");
  await open(page, "/rooms");
  await page.getByRole("main").getByRole("link", { name: /203/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Room 203" })).toBeVisible();
  await look(page, testInfo, "room");
  await lookAtForms(page, testInfo, ["Report a problem"]);
  await open(page, "/today");
  await page.getByRole("link", { name: "Check in Patience Nimely" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Check in Patience Nimely" }),
  ).toBeVisible();
  await look(page, testInfo, "check-in");
  await open(page, "/repairs");
  await lookAtForms(page, testInfo, [/^Close the room/, /^Repaired/]);
});

test("a bill, a payment and a check-out are accessible and fit", async ({ page }, testInfo) => {
  await signInAs(page, "manager");
  await open(page, "/bills?q=Daniel");
  await page.getByRole("link", { name: "Daniel Weah" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bill of Daniel Weah" })).toBeVisible();
  await look(page, testInfo, "bill");
  await lookAtForms(page, testInfo, ["Add to the bill", "Discount", "Give money back"]);
  await page.getByRole("link", { name: "Take a payment" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Take a payment" })).toBeVisible();
  await page.getByText("Liberian dollars", { exact: true }).click();
  await page.getByText("Mobile money", { exact: true }).click();
  await page.getByLabel("Amount in Liberian dollars").fill("1900");
  await expect(page.getByText("US$10.00").first()).toBeVisible();
  await look(page, testInfo, "payment");
  await openBooking(page, "Samuel Toe");
  await page.getByRole("link", { name: "Check out Samuel Toe" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check out Samuel Toe" })).toBeVisible();
  await look(page, testInfo, "check-out");
});
