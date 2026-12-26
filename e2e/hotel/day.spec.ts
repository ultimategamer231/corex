// The end of the day: counting blind, the difference, another person who closes; and expenses.
import { expect, test } from "@playwright/test";
import { look, lookAtForms, open, signInAs, switchTo, unique } from "./helpers";

test("count, explain, and the Manager closes the day", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  await open(page, "/close");
  // Nothing says what should be there before the count.
  await expect(page.getByText("Should be there")).toHaveCount(0);
  expect(await page.content()).not.toMatch(/expected":\d/);
  await page.getByLabel("US$50, how many").fill("2");
  await page.getByLabel("L$1,000, how many").fill("3");
  await expect(page.getByRole("region", { name: "US dollars", exact: true })).toContainText(
    "US$100.00",
  );
  await page.getByRole("button", { name: "I have counted" }).click();
  await expect(page.getByText("Should be there").first()).toBeVisible();
  await look(page, testInfo, "close-difference");
  await page.getByLabel("Why is there a difference?").fill("Change at the market");
  await page.getByRole("button", { name: "Send to the Manager" }).click();
  await expect(page.getByText(/^Sent\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Close / })).toHaveCount(0);

  await switchTo(page, "manager");
  await open(page, "/close");
  await expect(page.getByText("Change at the market").first()).toBeVisible();
  await lookAtForms(page, testInfo, ["Put in or take out"]);
  await page.getByLabel("Take out, US$").fill("50");
  await page.getByRole("button", { name: /^Close / }).click();
  await expect(page.getByText(/is closed\. Money from now on/)).toBeVisible();
});

test("ask, approve, pay", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  const what = `Water truck ${unique()}`;
  await open(page, "/expenses");
  await lookAtForms(page, testInfo, ["Ask for an expense"]);
  await page.getByRole("button", { name: "Ask for an expense" }).click();
  await page.getByLabel("What for?").fill(what);
  await page.getByLabel("Amount").fill("15");
  await page.getByLabel("Kind").selectOption("water");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const item = page.getByRole("listitem").filter({ hasText: what });
  await expect(item).toContainText("Somebody else decides");

  await switchTo(page, "manager");
  await open(page, "/expenses");
  await item.getByRole("button", { name: `Approve ${what}` }).click();
  await item.getByRole("button", { name: `It is paid ${what}` }).click();
  await expect(page.getByRole("row").filter({ hasText: what })).toContainText("US$15.00");
});

test("the housekeeper and the restaurant cannot open the money of the day", async ({ page }) => {
  for (const role of ["housekeeper", "restaurant"] as const) {
    await page.context().clearCookies();
    await signInAs(page, role);
    for (const path of ["/close", "/expenses"])
      expect((await page.goto(path))?.status(), `${role} ${path}`).toBe(404);
  }
});
