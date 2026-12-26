// What every public demo shares (SPEC.md 11.2, 11.3): the sign-in page, one-click sign-in,
// the role switcher, sign-outs that leave other visitors alone, and the guided tour.
import { randomInt } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { DEMOS, type DemoName } from "../packages/core/src/demo";
import { DEMO_TOURS } from "../packages/core/src/demo-tours";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "./helpers";

type Options = {
  demo: DemoName;
  /** Heading of the first page of the first role with a sign-in. */
  home: string | RegExp;
  /** Product prefilled on the website's quote page. */
  quote: string;
};

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** Marks the welcome messages as seen, for tests that are not about the tour. */
async function skipTours(page: Page, demo: DemoName) {
  const keys = DEMOS[demo].accounts.map((a) => `corex-tour-${demo}-${a.slug}-v1`);
  await page.addInitScript((all) => {
    for (const key of all) window.localStorage.setItem(key, "1");
  }, keys);
}

/** Every fault that was on the screen since `watchAlerts`, however short. */
const seenAlerts = async (page: Page) => {
  const all = await page.evaluate(
    () => (window as unknown as { alerts?: string[] }).alerts ?? ["Nobody watched."],
  );
  return all.filter((text) => /could not|did not work|Nobody watched/.test(text));
};

async function watchAlerts(page: Page) {
  await page.evaluate(() => {
    const alerts: string[] = [];
    (window as unknown as { alerts: string[] }).alerts = alerts;
    new MutationObserver(() => {
      for (const el of document.querySelectorAll("[role=alert]"))
        if (el.textContent) alerts.push(el.textContent);
    }).observe(document.body, { childList: true, subtree: true });
  });
}

async function clickRole(page: Page, label: string) {
  await open(page, "/login");
  await watchAlerts(page);
  await page.getByRole("button", { name: `Log in as ${label}`, exact: true }).click();
}

async function logIn(page: Page, label: string, home: string | RegExp) {
  await clickRole(page, label);
  await expect(page.getByRole("heading", { level: 1, name: home })).toBeVisible({
    timeout: 15_000,
  });
  // The answer "open the dashboard" is not a fault: nothing may flash up on the way.
  expect(await seenAlerts(page)).toEqual([]);
}

/** Signs in as a demo role with the welcome message out of the way. */
export function demoLogin({ demo, home }: Pick<Options, "demo" | "home">) {
  return async (page: Page, label: string, heading: string | RegExp = home) => {
    // Each sign-in is another visitor, so a long run does not reach the sign-in limit.
    const visitor = [randomInt(256), randomInt(256), randomInt(1, 255)].join(".");
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${visitor}` });
    await skipTours(page, demo);
    await logIn(page, label, heading);
  };
}

const switcher = (page: Page) => page.getByRole("button", { name: /^Viewing as / });

async function expectSoundLayout(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

/** The card points at the stop's menu entry, or at "More" when a phone keeps it there. */
async function expectPointsAtMenu(page: Page, href: string) {
  const spot = page.locator("[data-slot=tour-spotlight]");
  await expect(async () => {
    const box = await spot.boundingBox();
    const inMenu = page.locator(`nav[aria-label="Main"] a[href="${href}"]:visible`);
    const entry = (await inMenu.count()) > 0 ? inMenu : page.locator("[data-tour-more]:visible");
    const target = await entry.boundingBox();
    expect(box).not.toBeNull();
    expect(target).not.toBeNull();
    if (!box || !target) return;
    expect(Math.abs(box.x + box.width / 2 - (target.x + target.width / 2))).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - (target.y + target.height / 2))).toBeLessThan(2);
  }).toPass({ timeout: 5_000 });
}

export function demoTests({ demo, home, quote }: Options) {
  const { accounts, orgName, pitch } = DEMOS[demo];
  // Guests of the Loyalty demo have no sign-in, so its first member of staff is used here.
  const first = accounts.find((a) => !a.guest);
  if (!first) throw new Error("A demo needs accounts");

  test("the sign-in page offers every role and nothing about resets", async ({
    page,
  }, testInfo) => {
    for (const width of widths) {
      await setWidth(page, width);
      await open(page, "/login");
      const banner = page.getByRole("complementary", { name: "Demo notice" });
      await expect(banner).toContainText("Demo with sample data");
      await expect(page.getByText(/every night|resets/i)).toHaveCount(0);
      await expect(banner.getByRole("link", { name: "Get this system" })).toHaveAttribute(
        "href",
        new RegExp(`/contact\\?product=${quote}`),
      );
      await expect(page.getByText(orgName, { exact: true })).toBeVisible();
      await expect(page.getByText(pitch.headline)).toBeVisible();
      for (const { label } of accounts) {
        await expect(
          page.getByRole("button", { name: `Log in as ${label}`, exact: true }),
        ).toBeVisible();
      }
      await expect(page.getByRole("link", { name: "Forgot your password?" })).toHaveCount(0);
      await expectSoundLayout(page);
      if (width === 390 || width === 1440) {
        await saveScreenshot(page, testInfo, `${demo}-demo-login-${width}`);
      }
    }
  });

  test("the email form still signs in", async ({ page }) => {
    await skipTours(page, demo);
    await open(page, "/login");
    await page.getByText("Sign in with an email and password instead").click();
    await page.getByLabel("Email").fill(first.email);
    await page.getByLabel("Password").fill("Demo@2026");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: home })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("the foot of the sidebar stays on the screen under the demo banner", async ({ page }) => {
    await skipTours(page, demo);
    await page.setViewportSize({ width: 1366, height: 700 });
    await logIn(page, first.label, home);
    const person = page.locator("aside").getByRole("button", { name: /^Account menu for / });
    await expect(person).toBeInViewport({ ratio: 1 });
    await page.mouse.wheel(0, 2_000);
    await expect(person).toBeInViewport({ ratio: 1 });
    expect((await person.boundingBox())?.height).toBeLessThanOrEqual(60);
    // The name is shortened to fit ("Emmanuel S."), not cut off ("Emmanuel Su...").
    const cut = await person.locator("[aria-hidden=true].truncate").evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getBoundingClientRect().width - el.getBoundingClientRect().width;
    });
    expect(cut).toBeLessThanOrEqual(0.01);
  });

  test("a visitor who signs out leaves other visitors signed in", async ({ browser }) => {
    const visitors = await Promise.all([visitor(browser), visitor(browser)]);
    const [leaving, staying] = visitors;
    for (const page of visitors) await logIn(page, first.label, home);
    await leaving.getByRole("button", { name: /^Account menu/ }).click();
    await leaving.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(leaving).toHaveURL(/\/login/);
    await open(leaving, "/");
    await expect(leaving).toHaveURL(/\/login/);
    await open(staying, "/");
    await expect(staying.getByRole("heading", { level: 1, name: home })).toBeVisible();
    await Promise.all(visitors.map((page) => page.context().close()));
  });

  async function visitor(browser: Browser): Promise<Page> {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await skipTours(page, demo);
    return page;
  }

  // The medical center's patients and the hotel's guests have a page and no menu; e2e/clinic-demo
  // and e2e/hotel-demo try their tour.
  const withMenu = accounts.filter((a) => (demo !== "clinic" && demo !== "hotel") || !a.guest);

  test("every role has a tour that points at its menu, on a computer and a phone", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await clickRole(page, first.label);
    for (const account of [first, ...withMenu.filter((a) => a !== first)]) {
      const stops = DEMO_TOURS[demo][account.slug] ?? [];
      await setWidth(page, 1440);
      const welcome = page.getByRole("dialog", { name: `You are the ${account.label}` });
      if (account !== first) {
        await watchAlerts(page);
        await switcher(page).click();
        await page.getByRole("menuitem", { name: `${account.label} ${account.name}` }).click();
      }
      // The welcome message comes by itself the first time only.
      await expect(welcome).toBeVisible({ timeout: 15_000 });
      expect(await seenAlerts(page)).toEqual([]);
      if (account === first) {
        await expectSoundLayout(page);
        await saveScreenshot(page, testInfo, `${demo}-welcome-1440`);
        await welcome.getByRole("button", { name: "Explore on my own" }).click();
        await page.reload();
        await page.waitForLoadState("networkidle");
        await expect(welcome).toHaveCount(0);
        await page.getByRole("button", { name: "Take the tour" }).click();
      }
      for (const width of [1440, 390]) {
        await setWidth(page, width);
        if (width === 390) {
          await page.getByRole("button", { name: "Take the tour" }).click();
          if (account === first) await expectSoundLayout(page);
        }
        await welcome.getByRole("button", { name: "Start the tour" }).click();
        for (const [i, stop] of stops.entries()) {
          const card = page.getByRole("dialog", { name: stop.title });
          await expect(card).toContainText(`Stop ${i + 1} of ${stops.length + 1}`);
          await expect(page).toHaveURL(new RegExp(`${stop.href}(\\?|$)`), { timeout: 15_000 });
          await expect(card).toBeInViewport({ ratio: 1 });
          await expectPointsAtMenu(page, stop.href);
          await expect(card).toHaveCSS("z-index", "60");
          await expect(page.locator("[data-slot=tour-spotlight]")).toHaveCSS("z-index", "50");
          if (account === first && i === 1) {
            await expectSoundLayout(page);
            await saveScreenshot(page, testInfo, `${demo}-tour-${width}`);
          }
          await card.getByRole("button", { name: "Next stop" }).click();
        }
        const last = page.getByRole("dialog", { name: "Now be someone else" });
        await expect(last).toBeInViewport({ ratio: 1 });
        await last.getByRole("button", { name: "Finish" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(switcher(page)).toHaveAccessibleName(`Viewing as ${account.label}`);
      }
    }
  });

  test("the role switcher fits, and says who you are", async ({ page }, testInfo) => {
    await skipTours(page, demo);
    await logIn(page, first.label, home);
    for (const width of widths) {
      await setWidth(page, width);
      await switcher(page).click();
      await expect(page.getByRole("menuitem")).toHaveCount(accounts.length + (width < 768 ? 1 : 0));
      await expect(
        page.getByRole("menuitem", { name: `${first.label} ${first.name} You are here` }),
      ).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      if (width === 390 || width === 1440) {
        await saveScreenshot(page, testInfo, `${demo}-switcher-${width}`);
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menuitem")).toHaveCount(0);
    }
  });
}
