// The Loyalty demo, Corex Restaurant and Bar: the roles, a guest of one's own, the whole
// loop from the table's QR code to the reward, and presenter mode for meetings.
import { randomInt } from "node:crypto";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { guestCode, open, readQr } from "../loyalty/helpers";

const demo = { demo: "loyalty", home: "Add a stamp", quote: "loyalty" } as const;
/** Any role: each has its own first page, after the "Who would you like to be?" of the sign-in. */
const logInAs = demoLogin({ demo: "loyalty", home: /^(?!Who would)/ });
const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

demoTests(demo);

/** The welcome messages were seen before. */
const skipTours = () => {
  for (const role of ["guest", "waiter", "owner"])
    window.localStorage.setItem(`corex-tour-loyalty-${role}-v1`, "1");
};

const card = (page: Page) => page.getByRole("region", { name: "Stamp card" });

/** A second visitor: their own phone. */
async function guestPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    ...phone,
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": `10.8.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  await context.addInitScript(skipTours);
  return context.newPage();
}

async function becomeGuest(page: Page) {
  await open(page, "/login");
  await page.getByRole("button", { name: "Log in as Guest", exact: true }).click();
  await expect(page).toHaveURL(/\/me$/, { timeout: 15_000 });
  await expect(card(page)).toBeVisible();
}

test("one click makes a guest with three stamps, and the same one next time", async ({ page }) => {
  await page.addInitScript(skipTours);
  await becomeGuest(page);
  await expect(card(page)).toContainText("3 / 10");
  const code = await guestCode(page);
  await page.getByRole("button", { name: /^Viewing as Guest/ }).click();
  await page.getByRole("menuitem", { name: /^Waiter/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add a stamp" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("region", { name: "Your guest in this demo" })).toContainText(code);
});

test("from the table's QR code to half price, with two phones", async ({ page, browser }) => {
  test.setTimeout(45_000);
  // The owner's screen shows the codes for the tables; a visitor scans one.
  await logInAs(page, "Owner");
  await open(page, "/tables");
  const table = await readQr(page.getByRole("img", { name: "QR code for Table 7" }));
  expect(table).toMatch(/\/t\/table07$/);
  const guest = await guestPhone(browser);
  await open(guest, table);
  await expect(guest.getByText("Table 7")).toBeVisible();
  await expect(guest.getByText(/Your number is not kept/)).toBeVisible();
  const number = `0886${String(randomInt(1_000_000)).padStart(6, "0")}`;
  await guest.getByLabel("Your name").fill("Korto Visitor");
  await guest.getByLabel("Phone number").fill(number);
  await guest.getByRole("button", { name: "Get my stamp card" }).click();
  await expect(guest).toHaveURL(/\/me/, { timeout: 15_000 });
  await expect(card(guest)).toContainText("0 / 10");
  await guest.getByRole("button", { name: "Add three visits" }).click();
  await expect(card(guest)).toContainText("3 / 10");

  // The waiter opens the address in the guest's QR code, and later finds them by number.
  await logInAs(page, "Waiter");
  const code = await readQr(guest.getByRole("img", { name: /^Your code/ }));
  await open(page, code);
  await expect(page.getByRole("region", { name: "Guest", exact: true })).toContainText(
    "Korto Visitor",
  );
  await page.getByLabel(/Bill amount/).fill("18");
  await page.getByRole("button", { name: "Add the stamp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "4th stamp" })).toBeVisible();
  await expect(card(guest)).toContainText("4 / 10", { timeout: 15_000 });

  await guest.getByRole("button", { name: "Next visit" }).click();
  const reward = guest.getByRole("region", { name: "Today's reward" });
  await expect(reward).toContainText("50% off");
  const rewardCode = await readQr(reward.getByRole("img"));
  await open(page, "/redeem");
  await page.getByLabel(/code or phone number/).fill(number);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page.getByRole("region", { name: "Guest", exact: true })).toContainText(
    "Korto Visitor",
  );
  await open(page, rewardCode);
  await page.getByLabel(/Bill amount/).fill("24");
  await expect(page.getByText("US$12.00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use the reward and add the stamp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "pays US$12.00" })).toBeVisible();
  await expect(card(guest)).toContainText("5 / 10", { timeout: 15_000 });

  // The owner sees the guest, with a made-up number.
  await logInAs(page, "Owner");
  await open(page, "/guests?q=Korto");
  await page.getByRole("link", { name: "Korto Visitor" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Korto Visitor" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(number.slice(1));
  await guest.context().close();
});

test("the menu assistant answers, and knows what the waiter just sold out", async ({
  page,
  browser,
}) => {
  const guest = await guestPhone(browser);
  await becomeGuest(guest);
  await logInAs(page, "Waiter");
  await open(page, "/menu");
  const dish = page.getByRole("switch", { name: /Kanya/ });
  if ((await dish.getAttribute("aria-checked")) === "false") await dish.click();
  await expect(dish).toHaveAttribute("aria-checked", "true");
  await dish.click();
  await expect(dish).toHaveAttribute("aria-checked", "false");
  await open(guest, "/me/menu");
  await expect(guest.getByText("Demo answers from a sample menu")).toBeVisible();
  await guest.getByRole("textbox").fill("Do you have kanya?");
  await guest.getByRole("textbox").press("Enter");
  await expect(guest.getByRole("log")).toContainText(/sold out/i, { timeout: 15_000 });
  await dish.click();
  await expect(dish).toHaveAttribute("aria-checked", "true");
  await guest.context().close();
});

test("messages send nothing, and the sample stays as it is", async ({ page }) => {
  await logInAs(page, "Owner");
  await open(page, "/messages");
  await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);
  await open(page, "/card");
  await page.getByRole("button", { name: "Save the card" }).click();
  await expect(page.getByText("This is turned off in the demo.").first()).toBeVisible();
  await open(page, "/guests?q=Freeman");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Freeman/ })
    .first()
    .click();
  const form = page.getByRole("form", { name: "Guest details" });
  await form.getByLabel("Name").fill("Somebody Else");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText(/cannot change sample records/)).toBeVisible();
});

test("presenter mode shows the phone and the staff screen working together", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": `10.9.${randomInt(256)}.${randomInt(1, 255)}`,
  });
  await setWidth(page, 1440);
  await open(page, "/login");
  await page
    .getByRole("region", { name: "Presenter mode" })
    .getByRole("button", { name: "Open" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Step 1: Join" })).toBeVisible({
    timeout: 15_000,
  });
  const guest = page.frameLocator('iframe[title="The guest\'s phone"]');
  const staff = page.frameLocator('iframe[title="The staff screen"]');
  const step = (name: string) =>
    page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name });
  // The frames show the app without the demo's own line.
  await expect(guest.getByLabel("Your name")).toBeVisible();
  await expect(guest.getByRole("complementary", { name: "Demo notice" })).toHaveCount(0);
  await expect(staff.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(staff.getByRole("complementary", { name: "Demo notice" })).toHaveCount(0);

  await page.getByRole("button", { name: "Try it on your phone" }).click();
  expect(await readQr(page.getByRole("img", { name: /join on your own phone/ }))).toMatch(
    /\/t\/table04$/,
  );
  await page.keyboard.press("Escape");

  await guest.getByLabel("Your name").fill("Garmai Presenter");
  await guest
    .getByLabel("Phone number")
    .fill(`0777${String(randomInt(1_000_000)).padStart(6, "0")}`);
  await guest.getByRole("button", { name: "Get my stamp card" }).click();
  await expect(guest.getByRole("region", { name: "Your code" })).toBeVisible({ timeout: 15_000 });

  await step("Ask").click();
  await expect(guest.getByRole("form", { name: "Ask about the menu" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(staff.getByRole("switch").first()).toBeVisible();

  await step("Stamp").click();
  await page.getByRole("button", { name: "Add three visits" }).click();
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("3 / 10", {
    timeout: 15_000,
  });
  await expect(staff.getByRole("region", { name: "Guest", exact: true })).toContainText(
    "Garmai Presenter",
  );
  await staff.getByLabel(/Bill amount/).fill("18");
  await staff.getByRole("button", { name: "Add the stamp" }).click();
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("4 / 10", {
    timeout: 15_000,
  });
  await saveScreenshot(page, testInfo, "loyalty-presenter-stamp-1440");

  // Going on to the next visit opens the reward's code on the staff side by itself.
  await step("Reward").click();
  await page.getByRole("button", { name: "Go to the next visit" }).click();
  await expect(guest.getByRole("region", { name: "Today's reward" })).toContainText("50% off", {
    timeout: 15_000,
  });
  await expect(async () => {
    await staff.getByLabel(/Bill amount/).fill("24", { timeout: 2_000 });
    await expect(staff.getByText("US$12.00", { exact: true })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await saveScreenshot(page, testInfo, "loyalty-presenter-reward-1440");
  await staff.getByRole("button", { name: "Use the reward and add the stamp" }).click();
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("5 / 10", {
    timeout: 15_000,
  });

  await step("Rate").click();
  await guest.getByRole("radio", { name: /5 stars/ }).check({ force: true });
  await guest.getByRole("textbox").fill("Seen at the presentation");
  await guest.getByRole("button", { name: /Send/ }).click();
  await expect(guest.getByText("Thank you.").first()).toBeVisible();
  await step("Rate").click();
  await expect(staff.getByText("Seen at the presentation")).toBeVisible({ timeout: 15_000 });

  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
  await page.getByRole("button", { name: "New guest" }).click();
  await expect(guest.getByLabel("Your name")).toBeVisible({ timeout: 15_000 });
});

test("presenter mode needs the owner's demo sign-in", async ({ page }) => {
  await page.goto("/presenter");
  await expect(page).toHaveURL(/\/login/);
  await logInAs(page, "Waiter");
  await page.goto("/presenter");
  await expect(page).toHaveURL(/\/login/);
});

const screens: { role: string; path: string }[] = [
  { role: "Guest", path: "/me" },
  { role: "Guest", path: "/me/menu" },
  { role: "Waiter", path: "/stamp" },
  { role: "Owner", path: "/" },
  { role: "Owner", path: "/guests" },
  { role: "Owner", path: "/messages" },
  { role: "Owner", path: "/ratings" },
];

for (const { role, path } of screens) {
  test(`demo ${role} ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await logInAs(page, role);
    for (const width of widths) {
      await setWidth(page, width);
      await open(page, path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        await saveScreenshot(
          page,
          testInfo,
          `loyalty-demo-${role.toLowerCase()}${path.replaceAll("/", "-")}-${width}`,
        );
      }
    }
  });
}
