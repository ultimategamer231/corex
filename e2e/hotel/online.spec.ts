// The booking page: a guest books on a phone, without an account (HOT-11, HOT-18).
import { type Browser, expect, type Page, test } from "@playwright/test";
import { check, look, open, signInAs, unique } from "./helpers";

/** A phone of somebody else: nothing on it yet. */
async function phone(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  return context.newPage();
}

const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const spoken = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace(",", "");

/** Chooses days in the calendar, as a guest does. */
async function chooseDays(page: Page, from: string, until: string) {
  await open(page, "/book");
  for (const day of [from, until]) {
    const button = page.getByRole("button", { name: spoken(day) });
    for (let i = 0; i < 6 && !(await button.isVisible()); i += 1)
      await page.getByRole("button", { name: "The next month" }).click();
    await button.click();
  }
  await page.getByRole("button", { name: /^See rooms for/ }).click();
  await expect(page.getByRole("heading", { name: "Choose a room" })).toBeVisible();
}

async function bookAs(
  page: Page,
  stay: { from: number; type: string; name: string; reference?: string },
) {
  await chooseDays(page, iso(stay.from), iso(stay.from + 2));
  await page.getByText(stay.type, { exact: true }).click();
  await page.getByRole("button", { name: "Go on with this room" }).click();
  await page.getByLabel("Your name").fill(stay.name);
  await page.getByLabel("Phone or WhatsApp").fill(`0770${unique().slice(-6)}`);
  if (stay.reference) await page.getByLabel("Number in the money message").fill(stay.reference);
  await page.getByRole("button", { name: "Book the room" }).click();
  await expect(
    page.getByRole("heading", { name: `Booked, ${stay.name.split(" ")[0]}` }),
  ).toBeVisible();
  const card = page.getByRole("region", { name: /Your booking number/ }).first();
  return /[A-Z]+-\d+/.exec((await card.innerText()) ?? "")?.[0] ?? "";
}

test("a guest books, the front desk finds the money, the guest cancels in time", async ({
  browser,
}, testInfo) => {
  test.slow();
  const guest = await phone(browser);
  await open(guest, "/book");
  await expect(guest).toHaveTitle("Sample Guesthouse");
  // Without days there is nothing to see yet.
  await guest.getByRole("button", { name: "See rooms" }).click();
  await expect(guest.getByText("Tap the day you arrive.")).toBeVisible();
  await look(guest, testInfo, "book-1-days");
  await chooseDays(guest, iso(50), iso(52));
  await expect(guest.getByRole("radio")).toHaveCount(3);
  await look(guest, testInfo, "book-2-rooms");
  await guest.getByText("Deluxe", { exact: true }).click();
  await guest.getByRole("button", { name: "Go on with this room" }).click();
  await expect(guest.getByText(/^Free to cancel until/)).toBeVisible();

  // A number that is not a phone number stays on the form.
  await guest.getByLabel("Your name").fill("Joseph Mulbah");
  await guest.getByLabel("Phone or WhatsApp").fill("12");
  await guest.getByRole("button", { name: "Book the room" }).click();
  await expect(guest.getByText("Enter a phone number like 0770 001 234")).toBeVisible();
  await expect(guest.getByLabel("Your name")).toHaveValue("Joseph Mulbah");
  await look(guest, testInfo, "book-3-details");
  const reference = `CI${unique()}.A83`;
  await guest.getByLabel("Phone or WhatsApp").fill(`0770${unique().slice(-6)}`);
  await guest.getByLabel("Number in the money message").fill(reference);
  await guest.getByRole("button", { name: "Book the room" }).click();
  await expect(guest.getByRole("heading", { name: "Booked, Joseph" })).toBeVisible();
  await expect(guest.getByText("Checking the deposit")).toBeVisible();
  await expect(guest.getByText("Breakfast from 07:00. We have parking.")).toBeVisible();
  await look(guest, testInfo, "book-4-done");
  const file = await guest.request.get(
    (await guest.getByRole("link", { name: "Put it in my calendar" }).getAttribute("href")) ?? "",
  );
  expect(file.headers()["content-type"]).toContain("text/calendar");
  expect(await file.text()).toContain("SUMMARY:Sample Guesthouse\\, Deluxe");

  // The front desk looks in the account.
  const desk = await phone(browser);
  await desk.setViewportSize({ width: 1440, height: 900 });
  await signInAs(desk, "front-desk");
  await open(desk, "/bills");
  await desk
    .getByRole("listitem")
    .filter({ hasText: reference })
    .getByRole("button", { name: /^It is there/ })
    .click();
  await expect(desk.getByRole("listitem").filter({ hasText: reference })).toHaveCount(0);
  await open(desk, "/bookings");
  const row = desk.getByRole("row").filter({ hasText: "Joseph Mulbah" });
  await expect(row).toContainText("booking page");

  await guest.reload();
  await expect(guest.getByText("Booked", { exact: true })).toBeVisible();
  await guest.getByRole("button", { name: /^Cancel this booking/ }).click();
  await expect(guest.getByRole("dialog")).toContainText("You get your deposit back.");
  await guest.getByRole("button", { name: "Cancel my booking" }).click();
  await expect(guest.getByText(/^You get US\$\d+\.00 back\./)).toBeVisible();
  // The hotel sees what it has to give back.
  await open(desk, "/bills?show=back");
  await expect(desk.getByRole("row").filter({ hasText: "Joseph Mulbah" })).toBeVisible();
});

test("a booking opens on its own phone, or with a link that works once", async ({
  browser,
}, testInfo) => {
  test.slow();
  const guest = await phone(browser);
  const name = `Hawa Kollie${unique().replace(/\d/g, "")}`;
  const number = await bookAs(guest, { from: 60, type: "Standard", name });
  await expect(guest.getByText("Waits for the deposit")).toBeVisible();
  await check(guest);
  const id = /new=([0-9a-f-]+)/.exec(guest.url())?.[1] ?? "";

  // Another phone has nothing, whatever it knows.
  const other = await phone(browser);
  for (const path of ["/book/mine", `/book/mine?new=${id}`, `/book/mine?new=${number}`]) {
    await open(other, path);
    await expect(other).toHaveURL(/\/book$/);
  }
  expect((await other.request.get(`/book/calendar/${id}`)).status()).toBe(404);
  await open(other, `/bookings/${id}`);
  await expect(other).toHaveURL(/\/login/);

  // The front desk makes a link.
  const desk = await phone(browser);
  await signInAs(desk, "front-desk");
  await open(desk, `/bookings/${id}`);
  await desk.getByRole("button", { name: "Link for the guest" }).click();
  const link = desk.getByText(/\/book\/open\//);
  await expect(link).toBeVisible();
  await check(desk);
  const path = new URL(await link.innerText()).pathname;
  await desk.keyboard.press("Escape");

  // Looking does not use it up, pressing does.
  await open(other, path);
  await other.reload();
  await look(other, testInfo, "book-open-link");
  await other.getByRole("button", { name: "Open my booking on this phone" }).click();
  await expect(other.getByRole("heading", { name: number })).toBeVisible();
  await open(guest, "/book/mine");
  await expect(guest).toHaveURL(/\/book$/);
  const third = await phone(browser);
  await open(third, path);
  await expect(third.getByRole("heading", { name: "This link is over" })).toBeVisible();
  await check(third);

  // The money comes later, and the hotel does not find it at first.
  const wrong = `MP${unique()}`;
  await other.getByLabel("Number in the money message").fill(wrong);
  await other.getByRole("button", { name: "I sent the money" }).click();
  await expect(other.getByText("Checking the deposit")).toBeVisible();
  await open(desk, "/bills");
  await desk
    .getByRole("listitem")
    .filter({ hasText: wrong })
    .getByRole("button", { name: /^Not there/ })
    .click();
  await desk.getByRole("dialog").getByRole("button", { name: "It is not there" }).click();
  await expect(desk.getByRole("dialog")).toBeHidden();
  await expect(desk.getByRole("listitem").filter({ hasText: wrong })).toHaveCount(0);
  await other.reload();
  await expect(other.getByText(/We could not find your money/)).toBeVisible();
  await check(other);
  await other.getByRole("button", { name: /^Cancel this booking/ }).click();
  await other.getByRole("button", { name: "Cancel my booking" }).click();
  await expect(other.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("the page tells nothing about guests, rooms or how full the hotel is", async ({ browser }) => {
  const guest = await phone(browser);
  const seen: string[] = [];
  guest.on("response", (response) => {
    if (/text|json/.test(response.headers()["content-type"] ?? ""))
      void response.text().then(
        (text) => seen.push(text),
        () => undefined,
      );
  });
  const query = `from=${iso(1)}&until=${iso(3)}&adults=2&children=0`;
  for (const path of ["/book", `/book/rooms?${query}`, `/book/details?${query}`])
    await open(guest, path);
  const all = seen.join("\n");
  expect(all).toContain("Sample Guesthouse");
  for (const secret of ["Samuel Toe", "Daniel Weah", "Patience Nimely", "room_numbers", "Room 101"])
    expect(all).not.toContain(secret);
  // Days that make no sense lead back to the calendar, or say why.
  await open(guest, "/book/rooms?from=2020-01-01&until=2020-01-03");
  await expect(guest.getByText("This day is over. Choose today or later.")).toBeVisible();
  await open(guest, "/book/rooms?from=banana");
  await expect(guest).toHaveURL(/\/book$/);
  await open(guest, `/book/rooms?from=${iso(5)}&until=${iso(6)}&adults=19`);
  await expect(guest.getByText(/^Our largest room is for/)).toBeVisible();
  await check(guest);
});

test("the Owner says what guests can book, and closes the page", async ({ browser }, testInfo) => {
  test.slow();
  const owner = await phone(browser);
  const guest = await phone(browser);
  await signInAs(owner, "admin");
  await open(owner, "/settings?tab=online");
  await expect(owner.getByText(/\/book$/)).toBeVisible();
  await look(owner, testInfo, "settings-online");
  await owner.getByLabel("Family").uncheck();
  await owner.getByLabel("Longest stay, nights").fill("14");
  await owner.getByRole("button", { name: "Save the booking page" }).click();
  await expect(owner.getByText("Saved. Guests see it at once.").first()).toBeVisible();
  await open(guest, `/book/rooms?from=${iso(70)}&until=${iso(72)}&adults=2&children=0`);
  await expect(guest.getByRole("radio", { name: /Standard/ })).toBeVisible();
  await expect(guest.getByRole("radio", { name: /Family/ })).toHaveCount(0);
  await open(guest, `/book/rooms?from=${iso(70)}&until=${iso(90)}&adults=2&children=0`);
  await expect(guest.getByText(/up to 14 nights here/)).toBeVisible();
  await open(owner, "/settings?tab=online");
  await owner.getByLabel("Family").check();
  await owner.getByLabel("Longest stay, nights").fill("30");
  await owner.getByRole("button", { name: "Save the booking page" }).click();
  await expect(owner.getByText("Saved. Guests see it at once.").first()).toBeVisible();

  await open(owner, "/settings?tab=features");
  const feature = owner.getByRole("switch", { name: "Booking page" });
  await feature.click();
  await expect(feature).toHaveAttribute("aria-checked", "false");
  // The switch moves at once; the server follows.
  await expect(async () => {
    await open(guest, "/book");
    await expect(guest.getByText("You cannot book here at the moment.")).toBeVisible({
      timeout: 1000,
    });
  }).toPass();
  await check(guest);
  await feature.click();
  await expect(feature).toHaveAttribute("aria-checked", "true");
});
