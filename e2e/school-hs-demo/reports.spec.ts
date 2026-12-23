// The High School demo: reports with their downloads, and the activity history
// (docs/school-upgrade-plan.md, S9).
import { expect, test } from "@playwright/test";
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
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

for (const { role, path, heading } of [
  { role: "Admin", path: "/activity", heading: "Activity" },
  { role: "Principal", path: "/reports?report=attendance", heading: "Reports" },
  { role: "Registrar", path: "/reports?report=documents", heading: "Reports" },
]) {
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
      `hs-demo-${role}${path.replace(/[/?=]/g, "-")}-1440`.toLowerCase(),
    );
  });
}

test("every report opens, for all classes and for one, and downloads", async ({ page }) => {
  test.slow();
  await logInAs(page, "Principal");
  await open(page, "/reports");
  const tabs = page.getByRole("navigation", { name: "Reports" });
  for (const [tab, title, oneClass] of [
    ["Students", "Students by class", "Class list, Grade 11 A"],
    ["Attendance", "Attendance by class", "Attendance, Grade 11 A"],
    ["Grades", "Grades by class", "Grades, Grade 11 A"],
    ["Fees owed", "Fees owed by class", "Fees owed, Grade 11 A"],
    ["Money received", "Money received", null],
  ] as const) {
    await tabs.getByRole("link", { name: tab, exact: true }).click();
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
    if (oneClass) {
      await page.getByLabel("Class", { exact: true }).selectOption({ label: "Grade 11 A" });
      await page.getByRole("button", { name: "Show" }).click();
      await expect(page.getByRole("heading", { level: 2, name: oneClass })).toBeVisible();
    }
    for (const [name, type] of [
      ["Download PDF", "application/pdf"],
      ["Download Excel", XLSX],
    ] as const) {
      const href = await page.getByRole("link", { name }).getAttribute("href");
      const file = await page.request.get(href ?? "");
      expect(file.status(), `${tab} ${name}`).toBe(200);
      expect(file.headers()["content-type"]).toBe(type);
    }
  }

  await tabs.getByRole("link", { name: "To print" }).click();
  await page.getByLabel("Name or student number").fill("Kebeh");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByRole("link", { name: /^Report card for Kebeh/ }).first()).toBeVisible();
});

test("each office role gets its own reports, others none", async ({ page }) => {
  const kinds = async () =>
    page.getByRole("navigation", { name: "Reports" }).getByRole("link").allTextContents();
  await logInAs(page, "Registrar");
  await open(page, "/reports?report=received");
  expect(await kinds()).toEqual(["Students", "Attendance", "Grades", "To print"]);
  await expect(page.getByRole("heading", { level: 2, name: "Students by class" })).toBeVisible();
  for (const kind of ["received", "balances", "documents", "nothing"])
    expect((await page.request.get(`/reports/export?report=${kind}`)).status(), kind).toBe(404);

  await logInAs(page, "Finance Admin");
  await open(page, "/reports?report=documents");
  expect(await kinds()).toEqual(["Students", "Fees owed", "Money received"]);
  for (const kind of ["grades", "attendance"])
    expect((await page.request.get(`/reports/export?report=${kind}`)).status(), kind).toBe(404);

  await logInAs(page, "Teacher");
  expect((await page.goto("/reports"))?.status()).toBe(404);
  expect((await page.request.get("/reports/export?report=students")).status()).toBe(404);
});

test("the Admin sees what others did, narrowed to a person or a topic", async ({ page }) => {
  const title = `Debate ${Date.now()}`;
  await logInAs(page, "Principal");
  await open(page, "/calendar");
  await page.getByRole("button", { name: "Add a date" }).click();
  const form = page.getByRole("form", { name: "Date", exact: true });
  await form.getByLabel("Title").fill(title);
  await form.getByRole("button", { name: "Save date" }).click();
  await expect(
    page.getByRole("button", { name: new RegExp(title) }).locator("visible=true"),
  ).toBeVisible();
  expect((await page.goto("/activity"))?.status()).toBe(404);

  await logInAs(page, "Admin");
  await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
  await open(page, "/activity");
  const entry = page.getByRole("listitem").filter({ hasText: title });
  await expect(entry).toContainText(`Joseph Tarpeh added the calendar date "${title}"`);

  await page.getByLabel("What").selectOption({ label: "Attendance" });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText(/took attendance for/).first()).toBeVisible();
  await expect(entry).toHaveCount(0);
  const first = await page.getByRole("main").getByRole("listitem").first().textContent();
  await page.getByRole("link", { name: "Show older" }).click();
  await expect(page.getByRole("link", { name: "Back to the newest" })).toBeVisible();
  await expect(page.getByRole("main").getByText(first ?? "", { exact: true })).toHaveCount(0);

  await page.goto("/activity?area=sign-ins");
  await expect(page.getByText("Rebecca Nagbe signed in").first()).toBeVisible();

  // The same history on a student's page, for the Admin only.
  await open(page, "/students?q=kebeh+doe");
  await page
    .getByRole("link", { name: /Kebeh Doe/ })
    .locator("visible=true")
    .first()
    .click();
  await page
    .getByRole("navigation", { name: /Kebeh/ })
    .getByRole("link", { name: "Activity" })
    .click();
  await expect(page.getByText(/for Kebeh Doe/).first()).toBeVisible();
});
