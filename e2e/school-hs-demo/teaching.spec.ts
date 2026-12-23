// The High School demo's teaching pages: attendance, grade sheets, the Principal's
// approval and the timetable (docs/school-upgrade-plan.md, S6).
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

for (const { role, path, heading } of [
  { role: "Principal", path: "/attendance", heading: "Attendance" },
  { role: "Teacher", path: "/attendance", heading: "Attendance" },
  { role: "Principal", path: "/grades", heading: "Grades to approve" },
  { role: "Principal", path: "/grades?view=all", heading: "Grades" },
  { role: "Teacher", path: "/grades", heading: "Grades" },
  { role: "Registrar", path: "/timetable", heading: "Timetable" },
  { role: "Registrar", path: "/timetable?edit=yes", heading: "Timetable" },
  { role: "Registrar", path: "/timetable/times", heading: "Lesson times" },
  { role: "Parent", path: "/timetable", heading: "Timetable" },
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
      if (width === 390 || width === 1440)
        await saveScreenshot(
          page,
          testInfo,
          `hs-demo-${role}${path.replaceAll(/[^a-z]+/g, "-")}-${width}`.toLowerCase(),
        );
    }
  });
}

const queue = (page: Page) => page.getByRole("navigation", { name: "Grade sheets to approve" });

test("only the Principal approves: Registrar and Admin look at the grades", async ({ page }) => {
  for (const role of ["Registrar", "Admin"]) {
    await logInAs(page, role);
    await open(page, "/grades");
    await expect(page.getByRole("heading", { level: 1, name: "Grades" })).toBeVisible();
    await page.getByRole("link", { name: "Grade 11 A", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Grades, Grade 11 A" })).toBeVisible();
    await page.getByRole("link", { name: "Mathematics", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Grade 11 A, Mathematics" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Approve|Send back|Reopen/ })).toHaveCount(0);
    await expect(page.getByRole("spinbutton")).toHaveCount(0);
  }
});

test("the Principal reads a sheet on a phone and goes back to the list", async ({ page }) => {
  await logInAs(page, "Principal");
  await setWidth(page, 390);
  await open(page, "/grades");
  const links = queue(page).getByRole("link");
  expect(await links.count()).toBeGreaterThan(20);
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeHidden();
  await links.nth(1).click();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeVisible();
  await expect(queue(page)).toBeHidden();
  await page.getByRole("link", { name: /^All \d+ sheets$/ }).click();
  await expect(queue(page)).toBeVisible();
});

test("the teacher sees why a sheet came back, and large changes stand out", async ({ page }) => {
  await logInAs(page, "Teacher");
  await open(page, "/grades");
  const row = page.getByRole("row").filter({ hasText: "Sent back" }).first();
  await row.getByRole("link").click();
  await expect(page.getByText("The Principal sent this back")).toBeVisible();
  const first = page.getByRole("spinbutton").first();
  await page.waitForLoadState("networkidle");
  const before = Number(await first.inputValue());
  await first.fill(before > 50 ? "5" : "98");
  await expect(page.getByText(/^(Down|Up) [\d.]+ points$/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save grades" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Submit again" })).toHaveCount(0);
});

test("the Registrar adds a lesson; the teacher cannot be in two classes then", async ({ page }) => {
  await logInAs(page, "Registrar");
  const table = page.getByRole("region", { name: "Week" });
  const dialog = page.getByRole("dialog");
  // Friday's last lesson is free in Grades 7 to 12.
  const free = table.getByRole("button", { name: /^Add/ });
  const change = async (label: string) => {
    await open(page, "/timetable");
    const choose = page.getByRole("form", { name: "Choose a class or teacher" });
    await choose.getByRole("combobox").selectOption({ label });
    await choose.getByRole("button", { name: "Show" }).click();
    await page.waitForURL(/show=class/);
    await page.getByRole("link", { name: "Change", exact: true }).click();
    await page.waitForURL(/edit=yes/);
    await page.waitForLoadState("networkidle");
    await expect(free).toHaveCount(1);
    await free.click();
    const subject = dialog.getByRole("combobox", { name: /Subject/ });
    const maths = subject.getByRole("option", { name: /^Mathematics, / });
    await subject.selectOption((await maths.getAttribute("value")) ?? "");
    await dialog.getByRole("textbox", { name: "Room" }).fill("Library");
    await dialog.getByRole("button", { name: "Save lesson" }).click();
  };
  await change("Grade 11 A");
  await expect(dialog).toBeHidden();
  await expect(free).toHaveCount(0);

  await change("Grade 11 B");
  await expect(
    dialog.getByText("Musa Kromah already teaches Grade 11 A at this time"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(free).toHaveCount(1);
});
