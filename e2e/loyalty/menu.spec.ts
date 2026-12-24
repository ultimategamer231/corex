// The menu: the owner's list, "sold out" from the counter, and the guest's assistant.
import { expect, type Page, test } from "@playwright/test";
import { joinAsGuest, open, signInAs } from "./helpers";

const answers = (page: Page) => page.getByRole("log", { name: "Conversation" });

async function ask(page: Page, question: string) {
  await page.getByRole("textbox", { name: "Ask about the menu" }).fill(question);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(answers(page).getByText("Writing an answer")).toBeHidden();
}

test("a guest asks about the menu and gets dishes from it", async ({ page }) => {
  await joinAsGuest(page, "Comfort Dennis");
  await page.getByRole("link", { name: "Ask about the menu" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ask about the menu" })).toBeAttached();
  await expect(answers(page)).toContainText("Hi Comfort");

  await ask(page, "I have $10 and I don't eat meat");
  await expect(
    answers(page).getByRole("listitem").filter({ hasText: "Garden Salad" }),
  ).toContainText("$5");

  // The conversation goes on: "it" is the dish it just showed.
  await ask(page, "How much is the jollof?");
  await expect(answers(page)).toContainText("The Grilled Chicken with Jollof is $14.");
  await ask(page, "Any peanuts in it?");
  await expect(answers(page)).toContainText("has no peanut on its list");
  await expect(answers(page)).toContainText("please confirm with your waiter");

  await ask(page, "How many stamps do I have?");
  await expect(answers(page)).toContainText("You have 0 of 10 stamps.");

  // A suggested question is one press.
  const suggested = page.getByRole("button", { name: /^(What|Show me|Something)/ }).first();
  const text = await suggested.innerText();
  await suggested.click();
  await expect(answers(page).getByText(text)).toBeVisible();
});

test("the guest reads the whole menu", async ({ page }) => {
  await joinAsGuest(page, "Boakai Kamara");
  await open(page, "/me/menu?view=all");
  await expect(page.getByRole("region", { name: "Starters" })).toContainText(
    "Spicy Fried Plantain",
  );
  await expect(page.getByRole("region", { name: "Desserts" })).toContainText("contains peanut");
  await expect(page.getByText("tell your waiter before you order")).toBeVisible();
});

test("the menu is only for guests with a card", async ({ page }) => {
  await open(page, "/me/menu");
  await expect(page).toHaveURL(/\/me$/);
});

test("a dish goes on the list, sells out and is taken off", async ({ page, browser, baseURL }) => {
  await signInAs(page, "owner");
  await open(page, "/menu");
  await page.getByRole("link", { name: "Add a dish" }).click();
  await page.getByLabel("Name").fill("Pumpkin Soup");
  await page.getByLabel("Part of the list").fill("Starters");
  await page.getByLabel(/^Price/).fill("6.50");
  await page.getByLabel("What it is").fill("Pumpkin with ginger and coconut milk");
  await page.getByLabel("Gluten-free").check();
  await page.getByLabel("Gluten", { exact: true }).check();
  await page.getByRole("button", { name: "Add the dish" }).click();
  await expect(page.getByText(/also contains gluten/)).toBeVisible();
  await page.getByLabel("Gluten", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Add the dish" }).click();
  await expect(page.getByText("Pumpkin Soup added.")).toBeVisible();

  const guest = await browser.newPage({ baseURL });
  await joinAsGuest(guest, "Lorpu Sumo");
  await open(guest, "/me/menu");
  await ask(guest, "Tell me about the pumpkin soup");
  await expect(answers(guest)).toContainText("Pumpkin Soup is $6.50. Pumpkin with ginger");

  // The waiter says it is finished; the assistant knows at the next question.
  const waiter = await browser.newPage({ baseURL });
  await signInAs(waiter, "waiter");
  await open(waiter, "/menu");
  await expect(waiter.getByRole("link", { name: "Pumpkin Soup" })).toHaveCount(0);
  const available = waiter.getByRole("switch", { name: "Pumpkin Soup is available today" });
  await available.click();
  await expect(available).toHaveAttribute("aria-checked", "false");
  await expect(waiter.getByText("1 sold out today")).toBeVisible();
  await ask(guest, "Is there pumpkin soup today?");
  await expect(answers(guest)).toContainText("Pumpkin Soup is sold out today");
  await waiter.context().close();

  await open(page, "/menu?section=Starters");
  await page.getByRole("link", { name: "Pumpkin Soup" }).click();
  await page.getByRole("button", { name: "Remove this dish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page).toHaveURL(/\/menu$/);
  await expect(page.getByRole("link", { name: "Pumpkin Soup" })).toHaveCount(0);
  await guest.context().close();
});

test("the owner tries the assistant; a waiter cannot change the list", async ({
  page,
  browser,
  baseURL,
}) => {
  await signInAs(page, "owner");
  await open(page, "/menu/try");
  await ask(page, "What do you recommend?");
  await expect(answers(page)).toContainText("Grilled Chicken with Jollof");

  const waiter = await browser.newPage({ baseURL });
  await signInAs(waiter, "waiter");
  await open(waiter, "/menu/new");
  await expect(waiter.getByRole("button", { name: "Add the dish" })).toHaveCount(0);
  await waiter.context().close();
});
