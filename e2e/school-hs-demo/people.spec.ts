// The High School demo's people pages: student list and profile, admissions, guardians,
// staff and the WhatsApp message (docs/school-upgrade-plan.md, S5).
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

/** Kebeh Doe's page: the demo parent's daughter in Grade 11 A. */
async function openKebeh(page: Page): Promise<string> {
  await open(page, "/students?q=kebeh+doe");
  const row = page.getByRole("row").filter({ hasText: "Grade 11 A" });
  const href = (await row.getByRole("link").first().getAttribute("href")) ?? "";
  await open(page, href);
  await expect(page.getByRole("heading", { level: 1, name: /Kebeh .*Doe/ })).toBeVisible();
  return href;
}

async function check(page: Page, path: string, heading: string | RegExp) {
  for (const width of widths) {
    await setWidth(page, width);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
}

for (const { role, path, heading } of [
  { role: "Principal", path: "/students", heading: "Students" },
  { role: "Registrar", path: "/admissions", heading: "Admissions" },
  { role: "Registrar", path: "/guardians", heading: "Guardians" },
  { role: "Registrar", path: "/staff", heading: "Staff" },
]) {
  test(`${role} ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await logInAs(page, role);
    await check(page, path, heading);
    await saveScreenshot(page, testInfo, `hs-demo-people${path.replaceAll("/", "-")}-1440`);
  });
}

test("every tab of a student's page is accessible and fits", async ({ page }) => {
  test.slow();
  await logInAs(page, "Admin");
  const href = await openKebeh(page);
  const tabs = page.getByRole("navigation", { name: /Kebeh/ }).getByRole("link");
  await expect(tabs).toHaveText([
    "Overview",
    "Guardians",
    "Academics",
    "Attendance",
    "Fees",
    "Documents",
    "Details",
    "Activity",
  ]);
  for (const tab of [
    "",
    "guardians",
    "academics",
    "attendance",
    "fees",
    "documents",
    "details",
    "activity",
  ])
    await check(page, tab ? `${href}?tab=${tab}` : href, /Kebeh .*Doe/);
});

test("every step of an admission is accessible and fits", async ({ page }) => {
  test.slow();
  await logInAs(page, "Registrar");
  await open(page, "/admissions");
  const href = await page
    .getByRole("link", { name: "Continue with Patience Gbarnga" })
    .getAttribute("href");
  for (const step of ["student", "guardians", "class", "papers", "review"])
    await check(page, `${href}?step=${step}`, "Admit a student");
  await expect(page.getByRole("button", { name: "Admit student" })).toBeVisible();
});

test("the student list finds, filters and exports; the Registrar sees no money", async ({
  page,
}) => {
  await logInAs(page, "Principal");
  await open(page, "/students");
  await expect(page.getByText("1,008 students in 30 classes")).toBeVisible();
  const find = page.getByRole("search", { name: "Find students" });
  await find.getByRole("combobox", { name: "Class" }).selectOption({ label: "Grade 11 A" });
  await find.getByRole("combobox", { name: "Girls or boys" }).selectOption("female");
  await find.getByRole("button", { name: "Search" }).click();
  await page.waitForURL(/sex=female/);
  const found = Number((await page.getByText(/^\d+ students found$/).innerText()).split(" ")[0]);
  expect(found).toBeGreaterThan(3);
  expect(found).toBeLessThan(22);
  const rows = page.getByRole("region", { name: "Students" }).getByRole("row");
  await expect(rows).toHaveCount(found + 1);
  await expect(rows.filter({ hasText: "Grade 11 A" })).toHaveCount(found);

  const href = await page.getByRole("link", { name: "Export to Excel" }).getAttribute("href");
  const file = await page.request.get(href ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-disposition"]).toMatch(/students-\d{4}-\d{2}-\d{2}\.xlsx/);

  await logInAs(page, "Registrar");
  await open(page, "/students?balance=owes");
  await expect(page.getByText("1,008 students in 30 classes")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Balance" })).toHaveCount(0);
  await openKebeh(page);
  await expect(page.getByRole("link", { name: "Fees" })).toHaveCount(0);
  await expect(page.getByText(/US\$/)).toHaveCount(0);

  // The other way round: the Finance Admin sees fees, and no grades or attendance.
  await logInAs(page, "Finance Admin");
  const kebeh = await openKebeh(page);
  await expect(page.getByRole("link", { name: "Academics" })).toHaveCount(0);
  await open(page, `${kebeh}?tab=academics`);
  await expect(page.getByRole("region", { name: "Classes" })).toHaveCount(0);
  expect((await page.goto("/guardians"))?.status()).toBe(404);
  expect((await page.goto("/admissions"))?.status()).toBe(404);
});

test("a message to a parent is only a preview in the demo", async ({ page }, testInfo) => {
  await logInAs(page, "Principal");
  await openKebeh(page);
  await page.getByRole("button", { name: "Message parent" }).click();
  const dialog = page.getByRole("dialog", { name: "Message Comfort Doe" });
  await expect(dialog).toContainText("Kebeh's mother");
  await dialog.getByText("Absent today", { exact: true }).click();
  const text = dialog.getByLabel("You can change the words");
  await expect(text).toHaveValue(/Kebeh is not in school today/);
  await expect(dialog.getByText("Nothing is sent.")).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Open in WhatsApp" }).click();
  await expect(dialog.getByText(/In your own system, WhatsApp opens now/)).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390) await saveScreenshot(page, testInfo, "hs-demo-message-390");
  }
});

test("a brother is admitted with the parent the school already knows", async ({ page }) => {
  await logInAs(page, "Registrar");
  await open(page, "/admissions/new");
  const last = `Doe${Date.now().toString(36).slice(-5)}`;
  await page.getByRole("textbox", { name: "First name" }).fill("Varney");
  await page.getByRole("textbox", { name: "Last name" }).fill(last);
  await page.getByRole("combobox", { name: "Girl or boy" }).selectOption("male");
  await page.getByLabel("Date of birth").fill("2020-02-10");
  await page.getByRole("button", { name: "Next: guardians" }).click();
  await page.waitForURL(/step=guardians$/);
  await expect(page.getByText("No other student has this name and birth date.")).toBeVisible();

  await page.getByLabel("Name or phone of the parent or child").fill("0770111222");
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("button", { name: "Choose Comfort Doe" }).click();
  await expect(page.getByRole("region", { name: "Main guardian" })).toContainText(
    "already at the school",
  );
  await page.getByRole("button", { name: "Remove second guardian" }).click();
  await page.getByRole("button", { name: "Next: class" }).click();
  await page.waitForURL(/step=class$/);
  const chooser = page.getByRole("combobox", { name: "Class" });
  await chooser.selectOption({
    label: (await chooser.getByRole("option", { name: /^K-I A / }).innerText()).trim(),
  });
  await page.getByRole("button", { name: "Next: papers" }).click();
  await page.waitForURL(/step=papers$/);
  await page.getByRole("button", { name: "Next: review" }).click();
  await page.waitForURL(/step=review$/);
  await page.getByRole("button", { name: "Admit student" }).click();
  await expect(page.getByText(/Student admitted with number CIS-\d{4}-\d+/)).toBeVisible();
  await page.getByRole("link", { name: "Guardians", exact: true }).last().click();
  const comfort = page.getByRole("region", { name: "Comfort Doe" });
  await expect(comfort).toContainText("Also at the school");
  await expect(comfort).toContainText("Kebeh Doe");

  // The browser's Back button can bring back the first step of this admission. Another
  // child typed into it must not disappear into the student who was just admitted.
  const admitted = new URL(page.url()).pathname.split("/")[2] ?? "";
  await open(page, "/admissions/new");
  await page.locator('input[name="draft_id"]').evaluate((input, id) => {
    (input as HTMLInputElement).value = id;
  }, admitted);
  await page.getByRole("textbox", { name: "First name" }).fill("Musu");
  await page.getByRole("textbox", { name: "Last name" }).fill(last);
  await page.getByRole("combobox", { name: "Girl or boy" }).selectOption("female");
  await page.getByLabel("Date of birth").fill("2019-03-01");
  await page.getByRole("button", { name: "Next: guardians" }).click();
  await expect(page.getByText(/This admission is already finished/)).toBeVisible();
});

test("a visitor sees how a photo will look, and the demo keeps none", async ({ page }) => {
  await logInAs(page, "Registrar");
  await openKebeh(page);
  await open(page, `${new URL(page.url()).pathname}?tab=details`);
  const form = page.getByRole("form", { name: "Photo of Kebeh Doe" });
  await form.getByLabel("New photo").setInputFiles({
    name: "face.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  });
  await expect(form.getByRole("img", { name: "Kebeh Doe, as it will look" })).toBeVisible();
  await expect(form.getByRole("status")).toContainText("Photos are not saved in the demo");
  await expect(form.getByRole("button", { name: "Save photo" })).toHaveCount(0);
});
