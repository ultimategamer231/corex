// Messages: the list, the words for one guest, what is refused, the hotel's own texts, and
// messages from the page of a booking, a bill and an event (HOT-19).
import { expect, type Page, test } from "@playwright/test";
import { look, lookAtForms, open, signInAs, switchTo, unique } from "./helpers";

const h1 = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);
const words = (page: Page) => page.getByRole("textbox", { name: "Message" });
const row = (page: Page, name: string) => page.locator("main li").filter({ hasText: name });

/** A booking far away for somebody new, who agrees to messages or not. */
async function book(page: Page, name: string, agrees = true) {
  const from = 60 + (Number(unique()) % 250);
  await open(page, `/bookings/new?from=${day(from)}&until=${day(from + 2)}`);
  await page.getByRole("button", { name: "One more Standard" }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill(name);
  await page.getByLabel("Phone or WhatsApp").fill(`0770${unique().slice(-6)}`);
  if (agrees) await page.getByLabel(/^The guest agrees to receive messages/).check();
  await page.getByRole("button", { name: "Save booking" }).click();
  await expect(h1(page, name)).toBeVisible();
}

test("a new booking puts the guest on the list, once", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "front-desk");
  const name = `Letter ${unique()}`;
  await book(page, name);
  await open(page, "/messages");
  await row(page, name).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(words(page)).toHaveValue(new RegExp(`^Hello ${name}, this is Sample Guesthouse\\.`));
  await expect(words(page)).toHaveValue(
    /is confirmed: 1 room \(Standard\), from .+, 2 nights, US\$/,
  );
  await look(page, testInfo, "messages");

  // No room number, whoever writes it.
  const text = await words(page).inputValue();
  await words(page).fill(`${text} You get room 101.`);
  await expect(page.getByText(/^Leave the room number out/)).toBeVisible();
  await expect(page.getByRole("button", { name: "I sent it" })).toBeDisabled();
  await words(page).fill(`${text} See you soon.`);
  const link = page.getByRole("link", { name: "Open in WhatsApp" });
  await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/231770\d{6}\?text=Hello/);
  await expect(link).toHaveAttribute("href", /See%20you%20soon/);
  await page.getByRole("button", { name: "I sent it" }).click();
  await expect(page.getByText("Written down as sent.")).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);

  await page.getByRole("link", { name: "Sent", exact: true }).click();
  const sent = page.getByRole("row").filter({ hasText: name });
  await expect(sent).toContainText("Booking confirmed");
  await sent.getByText("Read it").click();
  await expect(sent.getByText(/See you soon\.$/)).toBeVisible();
  await look(page, testInfo, "messages-sent");
  await sent.getByRole("button", { name: /^Put back/ }).click();
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(sent).toHaveCount(0);

  // The guest asks for no more messages.
  await open(page, "/messages");
  await row(page, name).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await page.getByRole("button", { name: "No more messages" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "No more messages" }).click();
  await expect(row(page, name)).toHaveCount(0);
});

test("two colleagues send the same message", async ({ page, browser }) => {
  test.slow();
  await signInAs(page, "front-desk");
  const name = `Twice ${unique()}`;
  await book(page, name);
  await open(page, "/messages");
  await row(page, name).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  const other = await browser.newPage({ baseURL: "http://localhost:3015" });
  await signInAs(other, "manager");
  await open(other, "/messages");
  await row(other, name).getByRole("link").click();
  await expect(other.getByRole("heading", { level: 2, name })).toBeVisible();
  await other.getByRole("button", { name: "Skip this message" }).click();
  await expect(other.getByText("Skipped.")).toBeVisible();
  await page.getByRole("button", { name: "I sent it" }).click();
  await expect(page.getByText(/^A colleague sent this already/)).toBeVisible();
  await other.close();
});

test("on a phone: the list, then one message", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signInAs(page, "front-desk");
  await open(page, "/messages");
  await expect(words(page)).toBeHidden();
  await row(page, "Joshua Paye").getByRole("link").click();
  await expect(words(page)).toHaveValue(
    /We keep Garden terrace for Prayer breakfast, .+ Please send a deposit/,
  );
  await page.getByRole("link", { name: "All messages" }).click();
  await expect(words(page)).toBeHidden();
  await expect(row(page, "Joshua Paye")).toBeVisible();
});

test("from a booking, a payment and an event", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "front-desk");
  const name = `Asks ${unique()}`;
  await book(page, name);
  await page.getByRole("button", { name: "WhatsApp" }).click();
  await expect(page.getByRole("dialog").getByText(/Not sent yet/)).toBeVisible();
  await expect(words(page)).toHaveValue(/is confirmed/);
  await page.getByRole("button", { name: "I sent it" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "WhatsApp" }).click();
  await expect(page.getByRole("dialog").getByText(/Last sent: Today/)).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .getByRole("main")
    .getByRole("link", { name: /payment|deposit/i })
    .first()
    .click();
  await page.getByRole("textbox", { name: /^Amount/ }).fill("20");
  await page.getByRole("button", { name: /^Take/ }).click();
  await page.getByRole("button", { name: "Send it" }).click();
  await expect(words(page)).toHaveValue(
    /received US\$20\.00 on .+ Receipt R-\d+\. US\$\d+\.\d\d is left to pay\./,
  );
  await page.keyboard.press("Escape");

  // Somebody who did not agree has no button.
  await book(page, `Quiet ${unique()}`, false);
  await expect(page.getByText(/^Did not agree to messages/)).toBeVisible();
  await expect(page.getByRole("button", { name: "WhatsApp" })).toHaveCount(0);

  await open(page, "/halls");
  await page
    .getByRole("region", { name: "Next events" })
    .getByRole("link", { name: "Kpadeh wedding" })
    .click();
  await expect(h1(page, "Kpadeh wedding")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await lookAtForms(page, testInfo, ["Send the offer"]);
  await page.getByRole("button", { name: "Send the offer" }).click();
  await expect(words(page)).toHaveValue(
    /our offer for Kpadeh wedding: Mesurado Hall, .+90 people, US\$/,
  );
});

test("the office changes the words, nobody else", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "manager");
  await open(page, "/messages?tab=texts");
  await look(page, testInfo, "messages-texts");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Change Thank you" }).click();
  await words(page).fill("Thank you [name], come back to room [room]!");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/^\[room\] cannot be filled in here/)).toBeVisible();
  await words(page).fill("Thank you [name], come back to [hotel]!");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true }).first()).toBeVisible();
  const card = page.locator("main li").filter({ hasText: "come back to [hotel]!" });
  await expect(card).toContainText("Your words");

  await switchTo(page, "front-desk");
  await open(page, "/messages?tab=texts");
  await expect(card).toBeVisible();
  await expect(page.getByRole("button", { name: /^Change/ })).toHaveCount(0);
  for (const role of ["housekeeper", "restaurant"] as const) {
    await switchTo(page, role);
    await expect(page.getByRole("link", { name: "Messages" })).toHaveCount(0);
    expect((await page.goto("/messages"))?.status(), role).toBe(404);
  }
});
