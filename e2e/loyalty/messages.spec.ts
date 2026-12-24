// Messages to guests, ratings and invitations.
import { expect, test } from "@playwright/test";
import { confirm, joinAsGuest, open, signInAs, stamp } from "./helpers";

test("one press opens WhatsApp with the message, and the guest leaves the list (LOY-09)", async ({
  page,
  context,
}) => {
  await context.route("https://wa.me/**", (route) => route.fulfill({ body: "WhatsApp" }));
  await signInAs(page, "manager");
  await open(page, "/messages");
  // Emmanuel has a reward but did not agree to messages.
  await expect(page.getByRole("link", { name: "Emmanuel Dolo" })).toHaveCount(0);
  const popup = context.waitForEvent("page");
  await page.getByRole("link", { name: "Open in WhatsApp for Fatu Sheriff" }).click();
  const opened = new URL((await popup).url());
  expect(opened.pathname).toBe("/231880004410");
  const text = opened.searchParams.get("text") ?? "";
  expect(text).toMatch(/^Hi Fatu, your next visit to .+: 90% off\. Show code [A-Z]{2}-[A-Z0-9]{4}/);
  expect(text).toMatch(/Stop messages: http.+\/stop\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/Noted as sent/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Fatu Sheriff" })).toHaveCount(0);
});

// One after the other: both look at the message to Prince.
test.describe.serial("the message list", () => {
  test("a skipped message can be put back", async ({ page }) => {
    await signInAs(page, "manager");
    await open(page, "/messages");
    await page.getByRole("button", { name: "Skip Prince Gbowee" }).click();
    await expect(page.getByText("Skipped.")).toBeVisible();
    await open(page, "/messages?tab=sent");
    await confirm(page, "Put back the message to Prince Gbowee", "Put it back");
    await expect(page.getByRole("button", { name: /to Prince Gbowee/ })).toHaveCount(0);
    await open(page, "/messages");
    await expect(page.getByRole("button", { name: "Skip Prince Gbowee" })).toBeVisible();
  });

  test("the owner changes the words, and only words that are filled in", async ({ page }) => {
    await signInAs(page, "owner");
    await open(page, "/settings?tab=messages");
    const field = page.getByLabel("Has not come for three weeks");
    await field.fill("Hi [name], [reward] waits for you");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Nothing fills in [reward].")).toBeVisible();
    await field.fill("Hi [name], come back to [business]!");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await open(page, "/messages");
    await expect(page.getByText("Hi Prince, come back to")).toBeVisible();
    // The other settings are still there.
    await open(page, "/settings");
    await expect(page.getByLabel("Restaurant or bar")).toBeChecked();
  });
});

test("the daily text messages answer only to the secret", async ({ request }) => {
  expect((await request.get("/api/texts")).status()).toBe(401);
  const guess = { authorization: "Bearer " };
  expect((await request.get("/api/texts", { headers: guess })).status()).toBe(401);
});

test("a guest rates a visit after coming, and the owner reads it (LOY-10)", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = await browser.newPage({ baseURL });
  const code = await joinAsGuest(guest, "Ruth Cooper");
  await open(guest, "/me/rate");
  await expect(guest.getByText("You can rate after your first visit.")).toBeVisible();
  await signInAs(page, "waiter");
  await stamp(page, code);
  await open(guest, "/me");
  await guest.getByRole("link", { name: "How was today? Tell the owner" }).click();
  await expect(guest.getByRole("heading", { name: "How was today, Ruth?" })).toBeVisible();
  // The Google link is there before any stars, so it cannot depend on them.
  await expect(guest.getByRole("link", { name: "Review us on Google" })).toBeVisible();
  await guest.getByRole("button", { name: "Send to the owner" }).click();
  await expect(guest.getByText("Press one to five stars first.")).toBeVisible();
  await guest.getByRole("radio", { name: "2 stars" }).check({ force: true });
  await guest.getByLabel("Tell the owner more (optional)").fill("The soup was cold.");
  await guest.getByRole("button", { name: "Send to the owner" }).click();
  await expect(guest.getByText("Thank you. The owner has your rating.")).toBeVisible();
  await expect(guest.getByRole("link", { name: "Review us on Google" })).toBeVisible();

  const manager = await browser.newPage({ baseURL });
  await signInAs(manager, "manager");
  await open(manager, "/ratings?show=low");
  await expect(manager.getByRole("listitem").filter({ hasText: "Ruth Cooper" })).toContainText(
    "The soup was cold.",
  );
  await guest.context().close();
  await manager.context().close();
});

test("a friend joins with an invitation, and the guest gets the treat after the first stamp", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = await browser.newPage({ baseURL });
  const guestCode = await joinAsGuest(guest, "Hawa Dukuly");
  await open(guest, "/me/invite");
  const link = (await guest.getByText(/\/r\/[a-z0-9]{12}$/).innerText()).trim();
  expect(link).not.toContain(guestCode);
  const share = await guest.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href");
  expect(new URL(share ?? "").searchParams.get("text")).toContain(link);

  const friend = await browser.newPage({ baseURL });
  await friend.goto(link);
  await expect(friend.getByText("Hawa invited you")).toBeVisible();
  const code = await joinAsGuest(friend, "Decontee Reeves", new URL(link).pathname);
  await signInAs(page, "waiter");
  await stamp(page, code);
  await open(guest, "/me");
  await expect(guest.getByText("Thank you for inviting: Free drink")).toBeVisible();
  await guest.context().close();
  await friend.context().close();
});
