// The High School demo's payments pages: the lists, checking a payment, recording one, and
// what a family sees while it is checked (docs/school-upgrade-plan.md, S7).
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
  { role: "Finance Admin", path: "/payments", heading: "Payments" },
  { role: "Finance Admin", path: "/payments?show=all", heading: "Payments" },
  { role: "Finance Admin", path: "/payments/new?q=doe", heading: "Record a payment" },
  { role: "Principal", path: "/payments?show=rejected", heading: "Payments" },
  { role: "Parent", path: "/fees", heading: "Fees" },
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
      `hs-demo-${role}${path.replaceAll(/[^a-z]+/g, "-")}-1440`.toLowerCase(),
    );
  });
}

const table = (page: Page) => page.getByRole("region", { name: "Payments" });

test("the Principal and the Admin look at payments and cannot change them", async ({ page }) => {
  for (const role of ["Principal", "Admin"]) {
    await logInAs(page, role);
    await open(page, "/payments");
    await table(page).getByRole("link").first().click();
    await expect(page.getByText("The Finance Admin confirms or rejects it.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Confirm|Reject/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Record a payment" })).toHaveCount(0);
    expect((await page.goto("/payments/new"))?.status()).toBe(404);
  }
  await logInAs(page, "Registrar");
  expect((await page.goto("/payments"))?.status()).toBe(404);
});

test("a recorded payment waits, is checked, and then counts", async ({ page }) => {
  test.slow();
  await logInAs(page, "Finance Admin");
  await open(page, "/payments/new?q=doe");
  await page
    .getByRole("list", { name: "Students found" })
    .getByRole("link", { name: /Owes/ })
    .first()
    .click();
  await page.waitForURL(/student=/);
  await page.waitForLoadState("networkidle");
  const form = page.getByRole("form", { name: "Record a payment" });
  const record = async (reference: string) => {
    await form.getByLabel(/^Amount/).fill("2.00");
    await form.getByLabel("Paid by").selectOption("bank");
    await form.getByLabel("Reference").fill(reference);
    await form.getByRole("button", { name: "Record payment" }).click();
  };
  const reference = `TRF ${Date.now()}`;
  const address = page.url();
  await record(reference);
  await expect(page.getByText(/2\.00 from .* is saved\. It counts once/)).toBeVisible();

  // The same reference a second time is refused, however it is typed.
  await open(page, address);
  await record(reference.replace(" ", "-"));
  await expect(form.getByText("This reference was already used for another payment")).toBeVisible();

  await open(page, "/payments");
  const find = page.getByRole("search", { name: "Find payments" });
  await find.getByRole("searchbox").fill(reference.replace(" ", ""));
  await find.getByRole("button", { name: "Search" }).click();
  await expect(table(page).getByRole("row")).toHaveCount(2);
  await page.waitForLoadState("networkidle");
  const details = page.getByRole("region", { name: /Doe/ });
  await expect(details.getByText(reference)).toBeVisible();
  await expect(details.getByText("After you confirm")).toBeVisible();
  await details.getByRole("button", { name: "Confirm and issue receipt" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByText(/is confirmed\. Receipt RCT-\d{6} is ready\./)).toBeVisible();
  const href = await page.getByRole("link", { name: "Open the receipt" }).getAttribute("href");
  const pdf = await page.request.get(href ?? "");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});

test("a payment is rejected with a reason; the demo exports a short Excel file", async ({
  page,
}) => {
  await logInAs(page, "Finance Admin");
  await open(page, "/payments");
  // Not the first, so that other tests can count on it.
  await table(page).getByRole("row").nth(5).getByRole("link").click();
  await page.waitForURL(/id=/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Reject with a reason" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Reject payment" }).click();
  await expect(dialog.getByText("Enter a reason")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Not on the bank statement");
  await dialog.getByRole("button", { name: "Reject payment" }).click();
  await expect(page.getByText(/is rejected\. The balance did not change\./)).toBeVisible();
  const file = await page.request.get("/payments/export?show=confirmed");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("spreadsheet");
});

test("a family sees that its payment is being checked", async ({ page }) => {
  await logInAs(page, "Parent");
  await open(page, "/fees");
  await expect(page.getByText(/is being checked\./).first()).toBeVisible();
  expect((await page.goto("/payments"))?.status()).toBe(404);
});
