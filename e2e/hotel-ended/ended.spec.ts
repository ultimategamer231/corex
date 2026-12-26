import { expect, test } from "@playwright/test";
import { check, emailFor, open, PASSWORD, signInAs } from "../hotel/helpers";

// What a hotel sees after its subscription ended (docs/no-grace-plan.md, END-01, END-02).
// e2e/clinic-ended/fake-admin.mjs answers for Corex Admin.
const CLOSED = "http://localhost:3019";

test("everything can be looked at and exported", async ({ page }) => {
  await signInAs(page, "admin");
  const notice = page.getByRole("complementary", { name: "Subscription" });
  await expect(notice).toContainText("Your subscription ended on");
  await expect(notice).toContainText("Nothing new can be saved.");
  await check(page);
  await open(page, "/bills");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const file = await page.request.get("/reports/export?report=closed&format=xlsx");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("spreadsheet");
});

test("nothing can be saved, and the front desk gets no copy to work with", async ({ page }) => {
  await signInAs(page, "front-desk");
  const answer = await page.evaluate(async () => {
    const response = await fetch("/api/desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: null, day: null, stamp: null, waiting: 0 }),
    });
    return (await response.json()) as unknown;
  });
  expect(answer).toEqual({ stamp: null });

  await open(page, "/found");
  await page.getByRole("button", { name: "I found something" }).click();
  await page.getByLabel("Where?").selectOption({ index: 1 });
  await page.getByLabel("What did you find?").fill("Nobody saves this");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Nothing new can be saved: the subscription ended on/)).toBeVisible();
  await expect(page.getByLabel("What did you find?")).toHaveValue("Nobody saves this");
  await open(page, "/found");
  await expect(page.getByText("Nobody saves this")).toHaveCount(0);
});

test("guests are told to call instead of booking", async ({ page }) => {
  await open(page, "/book");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Book a room");
  await expect(page.getByText("You cannot book here at the moment.")).toBeVisible();
  await check(page);
});

test("after 30 more days there is one page, and nothing behind it opens", async ({ page }) => {
  await open(page, `${CLOSED}/login`);
  await page.getByLabel("Email").fill(emailFor("admin"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "This system is closed for now" })).toBeVisible();
  for (const path of ["/", "/bookings", "/reports", "/book", "/book/mine"]) {
    await page.goto(CLOSED + path);
    await expect(page).toHaveURL(`${CLOSED}/closed`);
  }
  const file = await page.request.get(`${CLOSED}/reports/export?report=closed&format=xlsx`);
  expect(file.headers()["content-type"]).toContain("text/html");
});
