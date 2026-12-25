// Booking on the screen: the price, a guest who was here before, and the last free room.
import { expect, type Page, test } from "@playwright/test";
import { open, signInAs, unique } from "./helpers";

/** A day far ahead that no other test uses. */
function dayAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function chooseDays(page: Page, from: string, until: string) {
  await page.getByLabel("Arrives", { exact: false }).first().fill(from);
  await page.getByLabel("Leaves").fill(until);
}

test("the front desk books two rooms, moves one and cancels the other", async ({ page }) => {
  await signInAs(page, "front-desk");
  await open(page, "/bookings/new");
  await chooseDays(page, dayAhead(200), dayAhead(203));
  await expect(page.getByRole("heading", { name: "Rooms free on all 3 nights" })).toBeVisible();
  await page.getByRole("button", { name: "One more Standard" }).click();
  await page.getByRole("button", { name: "One more Deluxe" }).click();
  const total = await page.getByTestId("total").textContent();
  const name = `Musu Test ${unique()}`;
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Save booking" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText(/^Saved\. Rooms/)).toBeVisible();
  await expect(page.locator("#details").locator("..").locator("..").locator("..")).toContainText(
    total ?? "?",
  );

  await page.getByRole("button", { name: /^Move room 2/ }).click();
  await page.getByLabel("New room").selectOption({ label: "Room 203" });
  await page.getByRole("dialog").getByRole("button", { name: "Move" }).click();
  await expect(page.getByRole("heading", { name: "Room 203" })).toBeVisible();

  await page.getByRole("button", { name: "Cancel this room 203" }).click();
  await page.getByLabel("Why?").fill("One guest less");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel this room" }).click();
  await expect(page.getByText("Why: One guest less")).toBeVisible();
});

test("a guest who was here before is offered while typing", async ({ page }) => {
  await signInAs(page, "front-desk");
  await open(page, "/bookings/new");
  await page.getByLabel("Phone or WhatsApp").fill("0770 000 302");
  await page.getByRole("button", { name: "Use this guest Kebbeh Varnie" }).click();
  await expect(page.getByText("Likes the ground floor")).toBeVisible();
  await page.getByRole("button", { name: "Somebody else" }).click();
  await expect(page.getByLabel("Name")).toBeVisible();
});

test("two people at two computers: only the first gets the last rooms", async ({ browser }) => {
  const from = dayAhead(230);
  const until = dayAhead(231);
  const desks = await Promise.all(
    [1, 2].map(async () => {
      const page = await (await browser.newContext()).newPage();
      await signInAs(page, "front-desk");
      await open(page, "/bookings/new");
      await chooseDays(page, from, until);
      const more = page.getByRole("button", { name: "One more Family" });
      await more.click();
      await more.click();
      await page.getByLabel("Name").fill(`Race ${unique()}`);
      return page;
    }),
  );
  await Promise.all(desks.map((p) => p.getByRole("button", { name: "Save booking" }).click()));
  const results = await Promise.all(
    desks.map((p) =>
      Promise.race([
        p
          .getByText(/^Saved\. Rooms/)
          .waitFor()
          .then(() => "saved"),
        p
          .getByText(/Family is full on some of these nights/)
          .waitFor()
          .then(() => "full"),
      ]),
    ),
  );
  expect(results.sort()).toEqual(["full", "saved"]);
  await Promise.all(desks.map((p) => p.context().close()));
});

test("the search finds a guest, a booking and a room", async ({ page }) => {
  await signInAs(page, "front-desk");
  await open(page, "/bookings/new");
  await page.keyboard.press("Control+k");
  const field = page.getByRole("dialog").getByRole("combobox");
  await field.fill("Kebbeh");
  await expect(page.getByRole("option", { name: /Kebbeh Varnie/ })).toBeVisible();
  await field.fill("301");
  await expect(page.getByRole("option", { name: /Room 301/ })).toBeVisible();
});

test("the housekeeper and the restaurant cannot open bookings", async ({ page }) => {
  for (const role of ["housekeeper", "restaurant"] as const) {
    await page.context().clearCookies();
    await signInAs(page, role);
    for (const path of ["/bookings", "/bookings/new", "/guests", "/calendar"]) {
      const response = await page.goto(path);
      expect(response?.status(), `${role} ${path}`).toBe(404);
    }
  }
});
