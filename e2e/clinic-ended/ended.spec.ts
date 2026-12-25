import { expect, type Page, test } from "@playwright/test";
import { emailFor, open, PASSWORD, signInAs } from "../clinic/helpers";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";

// What a hospital sees after its subscription ended (docs/no-grace-plan.md, END-01, END-02).
const CLOSED = "http://localhost:3021";

async function checkPage(page: Page) {
  await expectNoSeriousA11yViolations(page);
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

test("everything can be looked at and exported", async ({ page }) => {
  await signInAs(page, "admin");
  const notice = page.getByRole("complementary", { name: "Subscription" });
  await expect(notice).toContainText("Your subscription ended on");
  await expect(notice).toContainText("Nothing new can be saved.");
  await expect(notice.getByRole("link", { name: "Write to Corex" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/231770021026\?text=/,
  );
  await checkPage(page);

  await open(page, "/patients");
  await expect(page.getByRole("table").getByRole("link").first()).toBeVisible();
  const file = await page.request.get("/reports/export?report=cash&format=xlsx");
  expect(file.status()).toBe(200);
});

test("a new patient cannot be saved, and what was typed stays", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Nobody");
  await form.getByRole("textbox", { name: "Last name" }).fill("Tosave");
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByLabel("Date of birth").fill("1990-05-14");
  await form.getByRole("textbox", { name: "Phone", exact: true }).fill("0886 000 456");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(form.getByText(/Nothing new can be saved: the subscription ended on/)).toBeVisible();
  await expect(form.getByRole("textbox", { name: "Last name" })).toHaveValue("Tosave");
  await open(page, "/patients?q=Tosave");
  await expect(page.getByRole("link", { name: /Tosave/ })).toHaveCount(0);
});

test("patients are told to call instead of booking online", async ({ page }) => {
  await open(page, "/book");
  await expect(page.getByRole("heading", { name: "Online booking is closed" })).toBeVisible();
});

test("after 30 more days there is one page, and nothing behind it opens", async ({ page }) => {
  await open(page, `${CLOSED}/login`);
  await page.getByLabel("Email").fill(emailFor("admin"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "This system is closed for now" })).toBeVisible();
  await checkPage(page);
  for (const path of ["/", "/patients", "/reports", "/book"]) {
    await page.goto(CLOSED + path);
    await expect(page).toHaveURL(`${CLOSED}/closed`);
  }
  const file = await page.request.get(`${CLOSED}/reports/export?report=cash&format=xlsx`);
  expect(file.headers()["content-type"]).toContain("text/html");
});

test("a system that is open has no such page", async ({ page }) => {
  await page.goto("/closed");
  await expect(page).not.toHaveURL(/closed/);
});
