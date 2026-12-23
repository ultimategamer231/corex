// The High School demo (SPEC.md 11.2, 11.3): what every demo shares, and who may do what
// under the school's rules (docs/school-upgrade-plan.md, section 5).
import { expect, test } from "@playwright/test";
import { demoLogin, demoTests } from "../demo";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { HOME, open } from "../school/helpers";

const demo = { demo: "highschool", home: HOME, quote: "school-highschool" } as const;
const logInAs = demoLogin(demo);
demoTests(demo);

const screens = [
  { role: "Principal", path: "/", heading: HOME },
  { role: "Admin", path: "/", heading: HOME },
  { role: "Finance Admin", path: "/", heading: HOME },
  { role: "Teacher", path: "/", heading: HOME },
  { role: "Principal", path: "/grades", heading: "Grades" },
  { role: "Principal", path: "/fees", heading: "Fees" },
  { role: "Finance Admin", path: "/fees", heading: "Fees" },
];

for (const { role, path, heading } of screens) {
  test(`${role} ${path} is accessible and fits`, async ({ page }, testInfo) => {
    await logInAs(page, role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        const name = `${role} ${path}`.toLowerCase().replaceAll(/[^a-z]+/g, "-");
        await saveScreenshot(page, testInfo, `hs-demo-${name}-${width}`);
      }
    }
  });
}

test("the Admin and the Principal look at fees; only the Finance Admin changes them", async ({
  page,
}) => {
  for (const role of ["Admin", "Principal", "Finance Admin"]) {
    const editor = role === "Finance Admin" ? 1 : 0;
    await logInAs(page, role);
    await open(page, "/fees");
    await expect(page.getByRole("form", { name: "Issue term invoices" })).toHaveCount(editor);
    await open(page, "/fees/structures");
    await expect(page.getByRole("form", { name: "Add a fee item" })).toHaveCount(editor);
    await expect(page.getByRole("button", { name: /^Remove / }).first()).toBeVisible({
      visible: editor === 1,
    });
  }
  await logInAs(page, "Registrar");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Fees" })).toHaveCount(0);
});

test("the Principal's dashboard counts the whole school", async ({ page }) => {
  await logInAs(page, "Principal");
  await expect(page.getByText("1,008", { exact: true })).toBeVisible();
  await expect(page.getByText("24 grade sheets to approve", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Students by level" })).toContainText(
    /Kindergarten ABC, K-I and K-II\s*174/,
  );
  // The menu says so too, on every page.
  await open(page, "/students");
  await expect(
    page.getByRole("link", { name: /^Grades ?, 24 grade sheets to approve$/ }).first(),
  ).toBeVisible();
});

test("a mobile money payment waits, and counts once it is confirmed", async ({
  page,
}, testInfo) => {
  await logInAs(page, "Finance Admin");
  await open(page, "/fees");
  await page.getByRole("region", { name: "Debtors" }).getByRole("link").first().click();
  await page.waitForURL(/\/fees\/invoices\?student=/);
  const unpaid = page
    .getByRole("row")
    .filter({ has: page.getByRole("link") })
    .filter({ hasText: /issued|partially paid/i });
  await unpaid.first().getByRole("link").first().click();
  await page.waitForURL(/\/fees\/invoices\/[0-9a-f-]+$/);

  const form = page.getByRole("form", { name: "Record a payment" });
  await form.getByLabel(/^Amount/).fill("1.00");
  await form.getByLabel("Paid by").selectOption("mobile_money");
  await form.getByRole("button", { name: "Record payment" }).click();
  await expect(form.getByText("Enter the reference")).toBeVisible();
  const reference = `MM ${Date.now()}`;
  await form.getByLabel("Reference").fill(reference);
  const paid = page.getByText(/^Total/);
  const before = await paid.innerText();
  await form.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("It counts once it is confirmed.")).toBeVisible();

  const waiting = page.getByRole("region", { name: "Being checked" });
  await expect(waiting.getByRole("cell", { name: `Mobile money ${reference}` })).toBeVisible();
  for (const width of widths) {
    await setWidth(page, width);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
  }
  await saveScreenshot(page, testInfo, "hs-demo-payment-waiting-1440");
  expect(await paid.innerText()).toBe(before);
  await waiting.getByRole("button", { name: `Confirm ${reference}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm payment" }).click();
  await expect(waiting).toHaveCount(0);
  await expect(paid).not.toHaveText(before);
});
