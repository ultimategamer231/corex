// The Church demo, Corex Community Church: the roles and tours, the sample member's page
// for every visitor, and one payment from the member's phone to the treasurer.
import { randomInt } from "node:crypto";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";
import { DEMOS } from "../../packages/core/src/demo";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open } from "../church/helpers";

demoTests({ demo: "church", home: /^Good (morning|afternoon|evening)/, quote: "church" });

/** Any role: each has its own first page, after the question on the sign-in page. */
const logInAs = demoLogin({ demo: "church", home: /^(?!Who would)/ });
const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

/** Another visitor, with their own phone. */
async function memberPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    ...phone,
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": `10.9.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  await context.addInitScript(() => localStorage.setItem("corex-tour-church-member-v1", "1"));
  return context.newPage();
}

async function becomeMember(page: Page) {
  await open(page, "/login");
  await page.getByRole("button", { name: "Log in as Member", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: /, Grace$/ })).toBeVisible();
}

test("a payment from the member's phone counts after the treasurer found it", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const member = await memberPhone(browser);
  await becomeMember(member);
  await open(member, "/my/giving");
  await member.getByRole("button", { name: "I sent mobile money" }).click();
  const form = member.getByRole("dialog");
  const reference = `PP${randomInt(100_000, 999_999)}`;
  await form.getByLabel(/^Amount/).fill("35");
  await form.getByLabel(/^Currency/).selectOption("USD");
  await form.getByLabel(/^Sent with/).selectOption("orange_money");
  await form.getByLabel(/^Number of the payment/).fill(reference);
  await form.getByRole("button", { name: "Tell the treasurer" }).click();
  await expect(form).toHaveCount(0);

  await logInAs(page, "Treasurer");
  await open(page, "/giving/payments?show=waiting");
  const row = page.getByRole("listitem").filter({ hasText: reference });
  await expect(row).toContainText("written by the member");
  await row.getByRole("button", { name: /^Check/ }).click();
  await page.getByRole("button", { name: "Yes, the money is there" }).click();
  await expect(row).toHaveCount(0);
  await member.context().close();
});

test("a visitor who closed the page can open it again", async ({ browser }) => {
  const member = await memberPhone(browser);
  await open(member, "/my");
  await expect(
    member.getByRole("heading", { name: "Your page is not open on this phone" }),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(member);
  await member.getByRole("button", { name: "Open the sample member's page" }).click();
  await expect(member.getByRole("heading", { name: /, Grace$/ })).toBeVisible({ timeout: 15_000 });
  // Only this phone: the others belong to other visitors.
  await open(member, "/my/phones");
  await expect(member.getByRole("button", { name: /^Close/ })).toHaveCount(1);
  await member.context().close();
});

test("no sample number can be called or messaged by accident", async ({ page }) => {
  await logInAs(page, "Pastor");
  for (const path of ["/members", "/soul-winning", "/attendance", "/certificates", "/messages"]) {
    await open(page, path);
    const first = page.locator("main a[href*='-'][href*='/']").first();
    if (path !== "/messages" && (await first.count()) > 0) {
      await first.click();
      await page.waitForLoadState("networkidle");
    }
    await expect(page.locator("a[href^='tel:'], a[href*='wa.me/2']")).toHaveCount(0);
  }
});

test("settings are shown, and closed", async ({ page }) => {
  await logInAs(page, "Pastor");
  await open(page, "/settings");
  await expect(page.locator("main")).toContainText(/demo/i);
});

const screens: { role: string; paths: string[] }[] = [
  {
    role: "Pastor",
    paths: [
      "/",
      "/members",
      "/attendance",
      "/departments",
      "/soul-winning",
      "/giving",
      "/pledges",
      "/expenses",
      "/events",
      "/messages",
      "/certificates",
      "/reports",
    ],
  },
  { role: "Treasurer", paths: ["/", "/giving", "/pledges", "/expenses"] },
  { role: "Usher", paths: ["/door", "/door/today"] },
  { role: "Department head", paths: ["/", "/departments", "/soul-winning"] },
  { role: "Member", paths: ["/my", "/my/giving", "/my/events", "/my/bible"] },
];

for (const { role, paths } of screens) {
  for (const path of paths) {
    test(`demo ${role} ${path} is accessible and fits`, async ({ page }, testInfo) => {
      await logInAs(page, role);
      for (const width of widths) {
        await setWidth(page, width);
        await open(page, path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expectNoHorizontalOverflow(page);
        await expectTouchTargets(page);
        if (width === 390 || width === 1440)
          await saveScreenshot(
            page,
            testInfo,
            `church-demo-${role.toLowerCase().replaceAll(" ", "-")}${path.replaceAll("/", "-")}-${width}`,
          );
      }
    });
  }
}

test("every role has a line on the sign-in page", () => {
  for (const a of DEMOS.church.accounts) expect(a.summary).toBeTruthy();
});
