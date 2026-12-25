// Halls and events: the week and the month, booking a hall, what is refused, money, rooms for an
// event and cancelling (HOT-14, HOT-08, HOT-07).
import { expect, type Page, test } from "@playwright/test";
import { look, lookAtForms, open, signInAs, switchTo, unique } from "./helpers";

const h1 = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);
let next = 40;
/** A day far away that no other test uses. */
const far = () => day((next += 2) + (Number(unique()) % 7) * 60);

async function openEvent(page: Page, name: string) {
  await open(page, "/halls");
  await region(page, "Next events").getByRole("link", { name }).click();
  await expect(h1(page, name)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** Fills the form of a new event, up to the button. */
async function fill(
  page: Page,
  o: { name: string; hall: string; day: string; people: number; contact?: string },
) {
  await open(page, "/halls/new");
  await page.getByRole("combobox", { name: /^Hall/ }).selectOption({ label: o.hall });
  await page.getByRole("spinbutton", { name: /^How many people/ }).fill(String(o.people));
  await page.getByRole("textbox", { name: /^Starts/ }).fill(o.day);
  await page.getByRole("textbox", { name: /^Name of the event/ }).fill(o.name);
  await page
    .getByRole("textbox", { name: /^Name/ })
    .last()
    .fill(o.contact ?? `Contact ${unique()}`);
}
const GARDEN = "Garden terrace, up to 60 people";
const save = (page: Page) => page.getByRole("button", { name: "Save the event" });

test("a wedding with setting up, packages and a deposit", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "front-desk");
  const name = `Wedding ${unique()}`;
  const when = far();
  await fill(page, { name, hall: "Mesurado Hall, up to 120 people", day: when, people: 100 });
  await page.getByLabel(/^Keep the hall free/).check();
  const before = new Date(Date.parse(when) - 86_400_000).toISOString().slice(0, 10);
  await page.getByRole("textbox", { name: /^Setting up from/ }).fill(before);
  await page.getByRole("combobox", { name: "Setting up from, time" }).selectOption("18:00");
  await expect(page.getByText("Mesurado Hall is free then.")).toBeVisible();
  await page.getByLabel("For everybody, Buffet").check();
  await page.getByRole("button", { name: "One more Sound system" }).click();
  // 350 for the day, 75 for the evening before, 100 times 12, and 60.
  await expect(page.getByTestId("total")).toHaveText("US$1,685.00");
  await page.getByLabel(/^Wait 48 hours/).check();
  await look(page, testInfo, "event-new");
  await save(page).click();

  await expect(h1(page, name)).toBeVisible();
  await expect(region(page, "Bill").first()).toContainText("US$1,685.00");
  await expect(page.getByText(/^Waits for the deposit until/)).toBeVisible();
  await expect(page.getByText(/^The hall is blocked from/)).toBeVisible();

  // The deposit keeps the hall.
  await page.getByRole("link", { name: "Take a deposit" }).click();
  await page.getByRole("textbox", { name: /^Amount/ }).fill("500");
  await page.getByRole("button", { name: /^Take/ }).click();
  await expect(page.getByText(/US\$500\.00 received/)).toBeVisible();
  await page.getByRole("link", { name }).first().click();
  await expect(h1(page, name)).toBeVisible();
  await expect(page.getByText(/^Waits for the deposit until/)).toHaveCount(0);
  await expect(region(page, "Payments").first()).toContainText("US$1,185.00");

  // Something for this event only, and the paper for the family.
  await page.getByRole("button", { name: "Add to the bill" }).click();
  await page.getByRole("textbox", { name: /^What is it/ }).fill("Tent");
  await page.getByRole("textbox", { name: /^Amount/ }).fill("45");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(region(page, "Bill").first()).toContainText("US$1,730.00");
  const offer = await page
    .getByRole("link", { name: "Print the offer" })
    .getAttribute("href")
    .then((href) => page.request.get(href ?? ""));
  expect(offer.headers()["content-type"]).toBe("application/pdf");

  // Fewer people: only the buffet changes. The tent stays.
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await expect(h1(page, "Change the event")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("spinbutton", { name: /^How many people/ }).fill("80");
  await expect(page.getByTestId("total")).toHaveText("US$1,445.00");
  await look(page, testInfo, "event-change");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(region(page, "Bill").first()).toContainText("US$1,490.00");

  // Rooms for the family.
  await page.getByRole("link", { name: "Book rooms" }).click();
  await expect(page.getByText(`Rooms for ${name}.`)).toBeVisible();
  await page.getByRole("button", { name: "One more Standard" }).click();
  const family = `Aunt ${unique()}`;
  await page.getByRole("textbox", { name: /^Name/ }).fill(family);
  await page.getByRole("button", { name: "Save booking" }).click();
  await expect(h1(page, family)).toBeVisible();
  await openEvent(page, name);
  await expect(region(page, "Rooms for this event")).toContainText(family);

  // Money was paid, so the front desk cannot cancel it. The Manager says what is kept.
  await expect(page.getByText(/only the Manager or the Owner can cancel/)).toBeVisible();
  await switchTo(page, "manager");
  await openEvent(page, name);
  await look(page, testInfo, "event");
  await page.getByRole("button", { name: "Cancel the event" }).click();
  await page.getByRole("textbox", { name: /^Why/ }).fill("The groom is ill");
  await page.getByRole("textbox", { name: /^How much does the hotel keep/ }).fill("100");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel the event" }).click();
  await expect(page.getByText(/US\$400\.00 goes back to/)).toBeVisible();
});

test("a hall is never booked twice", async ({ page, browser }) => {
  test.slow();
  await signInAs(page, "front-desk");
  const when = far();
  const first = `Meeting ${unique()}`;
  await fill(page, { name: first, hall: GARDEN, day: when, people: 20 });
  // Somebody else has the same free hall in front of them at the same time.
  const other = await browser.newPage({ baseURL: "http://localhost:3015" });
  await signInAs(other, "manager");
  await fill(other, { name: `Choir ${unique()}`, hall: GARDEN, day: when, people: 20 });
  await expect(other.getByText("Garden terrace is free then.")).toBeVisible();
  await page.getByText("US$40.00 an hour").click();
  await expect(page.getByTestId("total")).toHaveText("US$400.00");
  await save(page).click();
  await expect(h1(page, first)).toBeVisible();
  await save(other).click();
  await expect(
    other.getByRole("alert").filter({ hasText: `Garden terrace is not free then: ${first}` }),
  ).toBeVisible();
  // The form says so before pressing, as soon as it looks again.
  await other.getByRole("combobox", { name: /^Hall/ }).selectOption({ index: 1 });
  await other.getByRole("combobox", { name: /^Hall/ }).selectOption({ label: GARDEN });
  await expect(other.getByText(new RegExp(`is not free then: ${first}`)).last()).toBeVisible();
  await expect(save(other)).toBeDisabled();
  // Right after the first one it works: 22:00 to 24:00.
  await other.getByRole("combobox", { name: "Ends, time" }).selectOption("24:00");
  await other.getByRole("combobox", { name: "Starts, time" }).selectOption("22:00");
  await expect(other.getByText("Garden terrace is free then.")).toBeVisible();
  await save(other).click();
  await expect(h1(other, /^Choir/)).toBeVisible();
  await other.close();
});

test("the form says what is wrong before saving", async ({ page }) => {
  await signInAs(page, "front-desk");
  await fill(page, { name: "Too many", hall: GARDEN, day: far(), people: 61 });
  await expect(page.getByText("Garden terrace is for up to 60 people.")).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await page.getByRole("spinbutton", { name: /^How many people/ }).fill("60");
  await page.getByRole("combobox", { name: "Ends, time" }).selectOption("11:00");
  await expect(page.getByText(/^The event ends after it starts/)).toBeVisible();
  await expect(save(page)).toBeDisabled();
});

test("a company pays for its meeting with the invoice of the month", async ({ page }) => {
  await signInAs(page, "front-desk");
  const name = `Board ${unique()}`;
  await fill(page, { name, hall: GARDEN, day: far(), people: 12, contact: "Ruth Kollie" });
  await page.getByLabel("Who pays?").selectOption({
    label: "Rivercess Water Project, on its invoice of the month",
  });
  await save(page).click();
  await expect(h1(page, name)).toBeVisible();
  await expect(region(page, "Event")).toContainText("Monthly invoice");
  await expect(page.getByRole("link", { name: /^Take a/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Open invoice" }).click();
  await expect(h1(page, /^Invoice of/)).toBeVisible();
  await expect(page.getByText(/^Garden terrace, /).first()).toBeVisible();
});

test("the week, the month and the lists", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "front-desk");
  await open(page, "/halls");
  await look(page, testInfo, "halls-week");
  await open(page, `/halls?from=${day(1)}`);
  await expect(
    page
      .getByRole("link", { name: /Kpadeh wedding/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Month", exact: true }).click();
  await expect(page.getByRole("link", { name: "This month" })).toBeVisible();
  await look(page, testInfo, "halls-month");
  await page.getByRole("link", { name: "Past", exact: true }).click();
  await expect(region(page, "Past")).toContainText("Teachers workshop");
  // Today and tomorrow are on the front desk.
  await open(page, "/today");
  await expect(region(page, "Halls today and tomorrow")).toContainText("Kpadeh wedding");
  await expect(region(page, "Halls today and tomorrow")).toContainText("food at 15:00");
  await openEvent(page, "Kpadeh wedding");
  await lookAtForms(page, testInfo, ["Add to the bill"]);
});

test("the Owner sets halls and packages, nobody else", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "admin");
  await open(page, "/prices");
  const hall = `Room ${unique()}`;
  await page.getByRole("button", { name: "Add a hall" }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill(hall);
  await page.getByRole("spinbutton", { name: /^Up to people/ }).fill("15");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Enter a price for a day or for an hour")).toBeVisible();
  await page.getByLabel("For an hour").fill("10");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(region(page, "Halls")).toContainText(hall);
  await lookAtForms(page, testInfo, ["Add a hall", "Add a package"]);
  await page.getByRole("button", { name: `Remove ${hall}` }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(region(page, "Halls")).not.toContainText(hall);

  await switchTo(page, "manager");
  await open(page, "/prices");
  await expect(region(page, "Halls")).toContainText("Mesurado Hall");
  await expect(page.getByRole("button", { name: "Add a hall" })).toHaveCount(0);
  for (const role of ["housekeeper", "restaurant"] as const) {
    await switchTo(page, role);
    await expect(page.getByRole("link", { name: "Halls and events" })).toHaveCount(0);
    expect((await page.goto("/halls"))?.status(), role).toBe(404);
  }
});
