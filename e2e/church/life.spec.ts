// Soul-winning, events and messages in the browser (docs/church-plan.md, C6).
import { type Browser, expect, type Page, test } from "@playwright/test";
import { open, type Role, signInAs, unique } from "./helpers";

async function personIn(browser: Browser, role: Role): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, role);
  return page;
}

test("a guest who asked for a visit is followed up and becomes a member", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAs(page, "secretary");
  await open(page, "/soul-winning");
  // Written by the church at the door, not here.
  await expect(page.getByRole("link", { name: "Patience Cole" }).first()).toBeVisible();
  const last = `Zor${unique()}`;
  await page.getByRole("button", { name: "Add a person" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(`Tenneh ${last}`);
  await dialog.getByLabel("Where you met").fill("Market outreach");
  await dialog.getByRole("button", { name: /^(Save|Add)/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Tenneh ${last}`);

  await page.getByRole("button", { name: "Write what happened" }).click();
  await dialog.getByLabel("It was").selectOption("visit");
  await dialog.getByLabel("In short").fill("Prayed together at home");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Prayed together at home")).toBeVisible();

  await page.getByRole("button", { name: "Joined the church" }).click();
  await expect(dialog.getByLabel("First name")).toHaveValue("Tenneh");
  await dialog.getByRole("button", { name: "Make a member" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Tenneh ${last}`);
  await open(page, `/members?q=${last}`);
  await expect(page.getByRole("link", { name: `Tenneh ${last}` }).first()).toBeVisible();
});

test("a department head sees only the people given to them", async ({ page }) => {
  await signInAs(page, "dept-head");
  await open(page, "/soul-winning");
  await expect(page.getByRole("link", { name: "Samuel Kpadeh" }).first()).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Patience Cole");
  await expect(page.getByRole("main")).not.toContainText("Abraham Varney");
  for (const path of ["/events", "/messages"]) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  }
});

test("an event is planned, answered and cancelled", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAs(page, "secretary");
  await open(page, "/events");
  const name = `Harvest ${unique()}`;
  await page.getByRole("button", { name: "Add an event" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill(name);
  const day = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
  await dialog.getByLabel(/^Day/).fill(day);
  await dialog.getByLabel("Begins at").fill("10:00");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();

  await page.getByRole("button", { name: "Write down an answer" }).click();
  await dialog.getByLabel("Member", { exact: true }).fill("daniel");
  await dialog.getByRole("button", { name: /Daniel/ }).click();
  await dialog.getByRole("button", { name: "Save and next" }).click();
  await expect(dialog.getByText("Saved.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Daniel Toe" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("1 will come");

  await page.getByRole("button", { name: "Cancel this event" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel the event" }).click();
  await expect(page.getByRole("button", { name: "It takes place after all" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Invite by WhatsApp" })).toHaveCount(0);
});

test("one press opens WhatsApp with the message, and it can be put back", async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await context.route("https://wa.me/**", (route) => route.fulfill({ body: "WhatsApp" }));
  await signInAs(page, "secretary");
  await open(page, "/messages?list=birthday");
  const popup = context.waitForEvent("page");
  await page.getByRole("link", { name: "Open in WhatsApp for Mercy Tokpa" }).click();
  const opened = new URL((await popup).url());
  expect(opened.pathname).toBe("/231880003318");
  const text = opened.searchParams.get("text") ?? "";
  expect(text).toMatch(/^Happy birthday, Mercy! .+ thanks God/);
  // In WhatsApp people answer; the link that stops messages is for texts.
  expect(text).not.toContain("/stop/");
  await expect(page.getByText(/Noted as sent/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Mercy Tokpa" })).toHaveCount(0);

  await open(page, "/messages?list=sent");
  await page.getByRole("button", { name: "Put back the message to Mercy Tokpa" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Put it back" }).click();
  await expect(page.getByRole("button", { name: /to Mercy Tokpa/ })).toHaveCount(0);
  await open(page, "/messages?list=birthday");
  await expect(page.getByRole("button", { name: "Skip Mercy Tokpa" })).toBeVisible();
});

test("the office writes a message, and only with words that are filled in", async ({ page }) => {
  await signInAs(page, "secretary");
  await open(page, "/messages");
  await page.getByRole("button", { name: "Write a message" }).click();
  const dialog = page.getByRole("dialog");
  const name = `Choir call ${unique()}`;
  await dialog.getByLabel("Short name").fill(name);
  await dialog.getByLabel("Who gets it").selectOption({ label: "Choir" });
  await dialog.getByLabel("The message").fill("Dear [nmae], practice begins at 5.");
  await dialog.getByRole("button", { name: "Make the list" }).click();
  await expect(dialog.getByText("[nmae] is not a word")).toBeVisible();
  await dialog.getByLabel("The message").fill("Dear [name], practice begins at 5.");
  await dialog.getByRole("button", { name: "Make the list" }).click();
  await expect(page.getByRole("heading", { name: "2 people to write to" })).toBeVisible();
  await expect(page.getByText("Dear Grace, practice begins at 5.")).toBeVisible();
  await page.getByRole("button", { name: "Close this list" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close it" }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
});

test("only who may see giving names gets the list of pledges (CHU-06)", async ({ browser }) => {
  const [treasurer, secretary] = await Promise.all([
    personIn(browser, "treasurer"),
    personIn(browser, "secretary"),
  ]);
  await open(treasurer, "/pledges");
  await treasurer.getByRole("link", { name: "Remind by WhatsApp" }).click();
  await expect(treasurer.getByRole("button", { name: "Skip Fatu Kamara" })).toBeVisible();
  await expect(treasurer.getByText(/left$/).first()).toBeVisible();
  // Their other lists belong to the office.
  await open(treasurer, "/messages?list=birthday");
  await expect(treasurer.getByRole("main")).not.toContainText("Mercy Tokpa");
  await open(secretary, "/messages?list=pledge");
  await expect(secretary.getByRole("main")).not.toContainText("Pledge");
});
