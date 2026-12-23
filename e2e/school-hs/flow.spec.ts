// SPEC.md 7.6 end-to-end flow, High School edition: new student, placement, grades,
// approval, publishing and report card PDF; parent portal and section attendance.
import { expect, test } from "@playwright/test";
import { confirm, open, signInAs } from "../school/helpers";

test.describe.configure({ mode: "serial" });

const suffix = Date.now().toString(36).slice(-5);
const student = { first: "Garmai", last: `Flomo${suffix}` };
let studentPath = "";

test("the Registrar admits a student into Grade 11 A", async ({ page }) => {
  await signInAs(page, "registrar");
  // The old address leads to the steps.
  await page.goto("/students/new");
  await page.waitForURL(/\/admissions\/new$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Next: guardians" }).click();
  await expect(page.getByText("Enter the first name")).toBeVisible();
  await page.getByRole("textbox", { name: "First name" }).fill(student.first);
  await page.getByRole("textbox", { name: "Last name" }).fill(student.last);
  await page.getByRole("combobox", { name: "Girl or boy" }).selectOption("female");
  await page.getByLabel("Date of birth").fill("2010-05-04");
  await page.getByRole("button", { name: "Next: guardians" }).click();
  await page.waitForURL(/step=guardians$/);

  const main = page.getByRole("region", { name: "Main guardian" });
  await main.getByRole("textbox", { name: "First name" }).fill("Hawa");
  await main.getByRole("textbox", { name: "Last name" }).fill(student.last);
  await main.getByRole("textbox", { name: "Phone" }).fill("0777 304 118");
  await page.getByRole("button", { name: "Add another guardian" }).click();
  const second = page.getByRole("region", { name: "Second guardian" });
  await second.getByRole("textbox", { name: "First name" }).fill("Peter");
  await second.getByRole("textbox", { name: "Last name" }).fill(student.last);
  // Stop here and come back, as on a busy morning.
  await page.getByRole("button", { name: "Save and close" }).click();
  await page.waitForURL(/\/admissions$/);
  await page.getByRole("link", { name: `Continue with ${student.first} ${student.last}` }).click();
  await expect(
    page
      .getByRole("region", { name: "Second guardian" })
      .getByRole("textbox", { name: "First name" }),
  ).toHaveValue("Peter");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Next: class" }).click();
  await page.waitForURL(/step=class$/);
  const chooser = page.getByRole("combobox", { name: "Class" });
  await chooser.selectOption({
    label: (await chooser.getByRole("option", { name: /^Grade 11 A / }).innerText()).trim(),
  });
  await page.getByRole("button", { name: "Next: papers" }).click();
  await page.waitForURL(/step=papers$/);
  await page.getByRole("checkbox", { name: "Birth certificate" }).check();
  await page.getByRole("button", { name: "Next: review" }).click();
  await page.waitForURL(/step=review$/);
  await expect(page.getByRole("region", { name: "Guardians" })).toContainText("Hawa");
  await page.getByRole("button", { name: "Admit student" }).click();
  await expect(page.getByText(/Student admitted with number SC-\d{4}-\d{4}/)).toBeVisible();
  await expect(page.getByText("Grade 11 A").first()).toBeVisible();
  studentPath = new URL(page.url()).pathname;
});

test("the homeroom teacher records the section's attendance", async ({ page }) => {
  await signInAs(page, "teacher");
  await open(page, "/attendance");
  // A teacher with one class lands in its register.
  await expect(page.getByText(/^Grade 11 A, /)).toBeVisible();
  await page.getByRole("radio", { name: `Absent, ${student.first} ${student.last}` }).check();
  await page.getByRole("button", { name: "Save attendance" }).click();
  await expect(page.getByText(/Attendance saved for \d+ students/)).toBeVisible();
});

test("the teacher enters and submits Period 1 Mathematics grades", async ({ page }) => {
  await signInAs(page, "teacher");
  await open(page, "/grades");
  await page.getByRole("link", { name: "Grade 11 A, Mathematics" }).click();
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { level: 1, name: "Grade 11 A, Mathematics" }),
  ).toBeVisible();
  for (const [name, score] of [
    ["Kebeh Doe", "88"],
    ["Sando Kamara", "71"],
    [`${student.first} ${student.last}`, "76.5"],
  ] as const) {
    await page.getByRole("spinbutton", { name: `Period 1 grade for ${name}` }).fill(score);
  }
  await page.getByRole("button", { name: "Save grades" }).click();
  await expect(page.getByText("3 grades saved.")).toBeVisible();
  await confirm(page, "Submit", "Submit grades");
  await expect(page.getByText("Period 1 grades are submitted")).toBeVisible();
});

test("the Registrar approves and publishes them", async ({ page }) => {
  await signInAs(page, "registrar");
  await open(page, "/grades");
  await page
    .getByRole("navigation", { name: "Grade sheets to approve" })
    .getByRole("link", { name: /Grade 11 A, Mathematics/ })
    .click();
  await expect(page.getByRole("heading", { name: "Grade 11 A, Mathematics" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await confirm(page, "Approve", "Approve");
  await expect(page.getByText("Mathematics is approved. Publish it")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await confirm(page, "Publish", "Publish");
  await expect(page.getByText("Families can see the grades now.")).toBeVisible();
});

test("the Registrar prints the new student's report card", async ({ page }) => {
  await signInAs(page, "registrar");
  await open(page, studentPath);
  const href = await page.getByRole("link", { name: "Report card" }).getAttribute("href");
  const response = await page.request.get(href ?? "");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("the parent sees the published grade and downloads the report card", async ({ page }) => {
  await signInAs(page, "parent");
  await open(page, "/grades");
  const current = page.getByRole("region", { name: /Semester 2/ }).first();
  await expect(current.getByRole("row", { name: /Mathematics/ })).toContainText("88.00");
  const href = await current.getByRole("link", { name: /Report card/ }).getAttribute("href");
  const pdf = await page.request.get(href ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});
