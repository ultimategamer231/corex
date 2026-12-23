// Every Church screen: accessibility, layout and touch targets at every width.
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, type Role, signInAs } from "./helpers";

async function check(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "usher", path: "/door", heading: /Prayer day|Sunday service/ },
  { role: "usher", path: "/door/guests", heading: "Welcome a guest" },
  { role: "usher", path: "/door/today", heading: /Prayer day|Sunday service/ },
  { role: "secretary", path: "/door", heading: /Prayer day|Sunday service/ },
  { role: "secretary", path: "/attendance", heading: "Attendance" },
  { role: "secretary", path: "/members?show=away", heading: "Members" },
  { role: "secretary", path: "/members", heading: "Members" },
  { role: "secretary", path: "/members?show=excused", heading: "Members" },
  { role: "secretary", path: "/members/pages", heading: "Members' own pages" },
  { role: "secretary", path: "/members/new", heading: "Add a member" },
  { role: "secretary", path: "/members/import", heading: "Import from Excel" },
  { role: "secretary", path: "/departments", heading: "Departments" },
  { role: "dept-head", path: "/departments", heading: "Choir" },
  { role: "admin", path: "/settings", heading: "Settings" },
  { role: "admin", path: "/settings?tab=users", heading: "Settings" },
  { role: "admin", path: "/settings?tab=branches", heading: "Settings" },
  { role: "admin", path: "/settings?tab=giving", heading: "Settings" },
  { role: "treasurer", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "treasurer", path: "/members?q=toe", heading: "Members" },
  { role: "treasurer", path: "/giving", heading: "Giving" },
  { role: "treasurer", path: "/giving/payments", heading: "Mobile money and bank" },
  { role: "admin", path: "/giving/corrections", heading: "Corrections" },
  { role: "secretary", path: "/giving", heading: "Giving" },
  { role: "treasurer", path: "/pledges", heading: "Building fund 2026" },
  { role: "admin", path: "/pledges", heading: "Building fund 2026" },
  { role: "treasurer", path: "/expenses", heading: "Expenses" },
  { role: "admin", path: "/expenses", heading: "Expenses" },
  { role: "secretary", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "secretary", path: "/soul-winning", heading: "Soul-winning" },
  { role: "dept-head", path: "/soul-winning", heading: "Soul-winning" },
  { role: "dept-head", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "secretary", path: "/events", heading: "Events" },
  { role: "secretary", path: "/events?show=month", heading: "Events" },
  { role: "secretary", path: "/messages?list=away", heading: "Messages" },
  { role: "secretary", path: "/messages?list=sent", heading: "Messages" },
  { role: "treasurer", path: "/messages", heading: "Messages" },
  { role: "secretary", path: "/bible?at=Psalm 100:3", heading: "Bible" },
  { role: "usher", path: "/bible?at=John 3:16", heading: "Bible" },
  { role: "secretary", path: "/certificates", heading: "Certificates" },
  { role: "secretary", path: "/certificates/new", heading: "New certificate" },
  { role: "secretary", path: "/certificates/new?kind=marriage", heading: "New certificate" },
  { role: "secretary", path: "/reports", heading: "Reports" },
  { role: "secretary", path: "/reports?report=attendance&part=departments", heading: "Reports" },
  { role: "secretary", path: "/reports?report=membership", heading: "Reports" },
  { role: "secretary", path: "/reports?report=souls", heading: "Reports" },
  { role: "treasurer", path: "/reports", heading: "Reports" },
  { role: "treasurer", path: "/reports?report=giving", heading: "Reports" },
  { role: "treasurer", path: "/reports?report=money", heading: "Reports" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await check(page);
      if (width === 390 || width === 1440) {
        const name = screen.path.replace(/[/?=]+/g, "-") || "-home";
        await saveScreenshot(page, testInfo, `church-${screen.role}${name}-${width}`);
      }
    }
  });
}

test("a service and its forms are accessible and fit", async ({ page }, testInfo) => {
  await signInAs(page, "secretary");
  await open(page, "/attendance");
  await setWidth(page, 390);
  for (const button of ["Add a service", "Edit Sunday service"]) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check(page);
    await page.keyboard.press("Escape");
  }
  await page
    .getByRole("list", { name: "Services" })
    .getByRole("link", { name: "Sunday service" })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Remove Patience Cole" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-secretary-service-${width}`);
  }
});

test("the page behind a card says nothing about its owner (CHU-15)", async ({ page }) => {
  await open(page, "/c/ABCDEFGHJKLM");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This is a member card");
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
  }
  await page.getByRole("link", { name: "I am an usher" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("a member's record, its forms and a department are accessible and fit", async ({
  page,
}, testInfo) => {
  await signInAs(page, "admin");
  await open(page, "/members?q=Grace");
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Grace Toe" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-admin-member-${width}`);
  }
  await setWidth(page, 390);
  for (const button of ["Record an excuse", "Add a member", "Add a child"]) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await page.getByRole("link", { name: "Choir" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Choir" })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-admin-department-${width}`);
  }
});

test("an open and a closed day, their forms and a member's giving are accessible and fit", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await signInAs(page, "treasurer");
  await setWidth(page, 390);
  for (const [state, buttons] of [
    ["Open", ["Add an envelope", "Change my count"]],
    ["Closed", ["Correct the count", "Add a forgotten envelope", "Correct the gift of Grace Toe"]],
  ] as const) {
    await open(page, "/giving");
    await page
      .getByRole("list", { name: "Days" })
      .getByRole("listitem")
      .filter({ hasText: state })
      .first()
      .getByRole("link")
      .click();
    await expect(page.getByRole("heading", { name: "Offering count" })).toBeVisible();
    for (const width of widths) {
      await setWidth(page, width);
      await check(page);
      if (width === 390 || width === 1440)
        await saveScreenshot(page, testInfo, `church-treasurer-day-${state}-${width}`);
    }
    await setWidth(page, 390);
    for (const button of buttons) {
      await page.getByRole("button", { name: button }).first().click();
      await check(page);
      await saveScreenshot(page, testInfo, `church-treasurer-${button.replaceAll(" ", "-")}`);
      await page.keyboard.press("Escape");
    }
  }
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Grace Toe");
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-treasurer-member-${width}`);
  }
});

test("an expense and the forms of pledges and expenses are accessible and fit", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await signInAs(page, "treasurer");
  await setWidth(page, 390);
  const forms = async (path: string, buttons: string[]) => {
    await open(page, path);
    for (const button of buttons) {
      await page.getByRole("button", { name: button }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check(page);
      const name = button.replace(/\W+/g, "-");
      await saveScreenshot(page, testInfo, `church-treasurer-${name}`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    }
  };
  await forms("/pledges", ["Add a pledge", "New campaign", "Change the pledge of Grace Toe"]);
  await forms("/expenses", ["Ask for an expense"]);
  await page
    .getByRole("list", { name: "Expenses" })
    .getByRole("link", { name: "Generator fuel" })
    .click();
  await expect(page.getByRole("heading", { name: "Generator fuel" })).toBeVisible();
  await forms(new URL(page.url()).pathname, ["Write down the payment", "Add a photo"]);
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
    if (width === 390 || width === 1440)
      await saveScreenshot(page, testInfo, `church-treasurer-expense-${width}`);
  }
});

test("a person in follow-up, an event and their forms are accessible and fit", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, "secretary");
  const look = async (name: string) => {
    for (const width of widths) {
      await setWidth(page, width);
      await check(page);
      if (width === 390 || width === 1440)
        await saveScreenshot(page, testInfo, `church-secretary-${name}-${width}`);
    }
    await setWidth(page, 390);
  };
  const forms = async (buttons: string[]) => {
    for (const button of buttons) {
      await page.getByRole("button", { name: button }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check(page);
      await saveScreenshot(page, testInfo, `church-secretary-${button.replace(/\W+/g, "-")}`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    }
  };
  await open(page, "/soul-winning");
  await forms(["Add a person"]);
  await page.getByRole("link", { name: "Korto Mulbah" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Korto Mulbah" })).toBeVisible();
  await look("contact");
  await forms(["Write what happened", "Joined the church", "Edit"]);
  await open(page, "/events");
  await forms(["Add an event"]);
  await page.getByRole("link", { name: "Watch Night service" }).click();
  await expect(page.getByRole("heading", { name: "Who is serving" })).toBeVisible();
  await look("event");
  await forms(["Write down an answer", "Edit"]);
  await open(page, "/messages?list=birthday");
  await forms(["Write a message", "Edit"]);
});

test("certificates, statements and the big screen are accessible and fit", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const look = async (name: string) => {
    for (const width of widths) {
      await setWidth(page, width);
      await check(page);
      await saveScreenshot(page, testInfo, `church-${name}-${width}`);
    }
  };
  await signInAs(page, "pastor");
  await open(page, "/certificates");
  await page.getByRole("link", { name: /James/ }).first().click();
  await expect(page.getByRole("button", { name: "Sign it" })).toBeVisible();
  await look("pastor-certificate-waiting");
  await open(page, "/certificates?show=baptism");
  await page.getByRole("link", { name: /Grace/ }).first().click();
  await expect(page.getByRole("link", { name: "Print or save PDF" })).toBeVisible();
  await look("pastor-certificate-signed");
  await open(page, "/bible?at=Psalm 100");
  // A window over the whole screen cannot change its width, so the text covers the page only.
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error("no"));
  });
  await page.getByRole("button", { name: "Show on a big screen" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await look("pastor-big-screen");
  await page.keyboard.press("Escape");
  await page.context().clearCookies();
  await signInAs(page, "treasurer");
  await open(page, "/reports?report=statements");
  await page.getByRole("link", { name: /Grace/ }).first().click();
  await expect(page.getByRole("heading", { name: "Giving statement", exact: true })).toBeVisible();
  await look("treasurer-statement");
});

test("the page that stops messages is accessible and fits (CHU-17)", async ({ page }) => {
  await open(page, "/stop/6b1f7a52-1111-4222-8333-944445555666");
  for (const width of widths) {
    await setWidth(page, width);
    await check(page);
  }
  await page.getByRole("button", { name: "Stop messages" }).click();
  await expect(page.getByText("This link does not work any more.")).toBeVisible();
});
