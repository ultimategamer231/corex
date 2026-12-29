// The High School demo for families, the report card, ID cards and the calendar
// (docs/school-upgrade-plan.md, S8).
import { expect, type Page, test } from "@playwright/test";
import { demoLogin } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { HOME, open } from "../school/helpers";

const logInAs = demoLogin({ demo: "highschool", home: HOME });

async function expectPdf(page: Page, href: string | null) {
  const response = await page.request.get(href ?? "");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
}

const screens: { role: string; path: string; heading: string | RegExp }[] = [
  { role: "Parent", path: "/", heading: HOME },
  { role: "Student", path: "/", heading: HOME },
  { role: "Parent", path: "/attendance", heading: "Attendance" },
  { role: "Parent", path: "/grades", heading: "Grades: Kebeh Doe" },
  { role: "Principal", path: "/calendar", heading: /^[A-Z][a-z]+ 20\d\d$/ },
  { role: "Teacher", path: "/grades/remarks", heading: "Report card remarks" },
];

for (const { role, path, heading } of screens) {
  test(`${role} ${path} is accessible and fits`, async ({ page }, testInfo) => {
    test.slow();
    await logInAs(page, role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
    }
    await saveScreenshot(
      page,
      testInfo,
      `hs-demo-${role}${path.replaceAll("/", "-")}-1440`.toLowerCase(),
    );
  });
}

test("a parent changes between children, on every page", async ({ page }) => {
  await logInAs(page, "Parent");
  await expect(page.getByRole("heading", { name: "Kebeh's class teacher" })).toBeVisible();
  const children = page.getByRole("navigation", { name: "Children" });
  await children.getByRole("link", { name: /Sando/ }).click();
  await expect(page.getByRole("heading", { name: "Sando's class teacher" })).toBeVisible();
  await page.getByRole("link", { name: "See the days missed" }).click();
  await expect(page.getByText(/^Sando Doe, K-II A/)).toBeVisible();
  await open(page, "/grades");
  await children.getByRole("link", { name: /Sando/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Grades: Sando Doe" })).toBeVisible();
  await expect(page.getByText("Class teacher's remarks").first()).toBeVisible();
  await expectPdf(
    page,
    await page
      .getByRole("link", { name: /^Report card/ })
      .first()
      .getAttribute("href"),
  );

  // Another family's child in the address shows the parent's own.
  await open(page, "/attendance?student=00000000-0000-4000-8000-000000000000");
  await expect(page.getByText(/^Kebeh Doe, /)).toBeVisible();
  // Not for families: remarks, ID cards and the office's reports.
  expect((await page.goto("/grades/remarks"))?.status()).toBe(404);
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/grades$/);
});

test("the class teacher writes remarks, and the parent reads them", async ({ page }) => {
  await logInAs(page, "Teacher");
  await open(page, "/grades");
  await page.getByRole("link", { name: "Report card remarks" }).click();
  await page.waitForURL(/\/grades\/remarks/);
  await page.waitForLoadState("networkidle");
  const remark = `A good start, keep it up. ${Date.now()}`;
  const form = page.getByRole("form", { name: "Remarks" });
  await form.getByLabel("Kebeh Doe").fill(remark);
  await form.getByRole("button", { name: "Save remarks" }).click();
  await expect(form.getByText("1 remark saved.")).toBeVisible();
  await form.getByLabel("Kebeh Doe").fill("");
  await form.getByRole("button", { name: "Save remarks" }).click();
  await expect(form.getByText(/can be changed, but not left empty/)).toBeVisible();

  await logInAs(page, "Parent");
  await open(page, "/grades");
  await expect(page.getByText(remark)).toBeVisible();
});

test("the Registrar prints an ID card from the profile", async ({ page }) => {
  await logInAs(page, "Registrar");
  await open(page, "/students?q=kebeh+doe");
  await page
    .getByRole("link", { name: /Kebeh Doe/ })
    .locator("visible=true")
    .first()
    .click();
  const href = await page.getByRole("link", { name: "ID card" }).getAttribute("href");
  await expectPdf(page, href);
  await logInAs(page, "Finance Admin");
  expect((await page.request.get(href ?? "")).status()).toBe(404);
});

test("the Principal adds a date that a parent sees; sample dates stay", async ({ page }) => {
  await logInAs(page, "Principal");
  await open(page, "/calendar");
  await page.getByRole("button", { name: "Add a date" }).click();
  const form = page.getByRole("form", { name: "Date", exact: true });
  await form.getByRole("button", { name: "Save date" }).click();
  await expect(form.getByText("Enter a title")).toBeVisible();
  const title = `Choir ${Date.now()}`;
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Time").fill("15:00");
  await form.getByLabel("Note").fill("Bring your song book.");
  await form.getByRole("button", { name: "Save date" }).click();
  const added = page.getByRole("button", { name: new RegExp(title) }).locator("visible=true");
  await expect(added).toBeVisible();

  // A sample date cannot be removed. In the last week of a month the next month begins with
  // the days of this one, so the dates that the tests add are left out.
  await page.getByRole("link", { name: "Later" }).click();
  await page.waitForURL(/month=/);
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("table")
    .getByRole("button")
    .filter({ hasNotText: /Choir|Debate/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Remove this date" }).click();
  await expect(page.getByText(/cannot change sample records/)).toBeVisible();

  await logInAs(page, "Parent");
  await open(page, "/calendar");
  await added.click();
  await expect(page.getByRole("dialog")).toContainText("Bring your song book.");
  await expect(page.getByRole("dialog").getByRole("button", { name: /Save|Remove/ })).toHaveCount(
    0,
  );

  await logInAs(page, "Principal");
  await open(page, "/calendar");
  await added.click();
  await page.getByRole("button", { name: "Remove this date" }).click();
  await expect(added).toHaveCount(0);
});
