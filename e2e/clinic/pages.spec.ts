// Clinic screens: accessibility, layout and touch targets at every width.
import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { HOME, open, type Role, signInAs } from "./helpers";

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: HOME },
  { role: "admin", path: "/?show=month", heading: HOME },
  { role: "clinician", path: "/", heading: HOME },
  { role: "cashier", path: "/", heading: HOME },
  { role: "admin", path: "/activity", heading: "Staff activity" },
  { role: "admin", path: "/activity?area=views", heading: "Staff activity" },
  { role: "admin", path: "/reports", heading: "Reports" },
  { role: "admin", path: "/reports?report=unpaid", heading: "Reports" },
  { role: "admin", path: "/reports?report=doctors", heading: "Reports" },
  { role: "admin", path: "/reports?report=wards", heading: "Reports" },
  { role: "lab", path: "/reports", heading: "Reports" },
  { role: "admin", path: "/reports?report=services", heading: "Reports" },
  { role: "admin", path: "/reports?report=refunds", heading: "Reports" },
  { role: "admin", path: "/refunds", heading: "Refunds" },
  { role: "admin", path: "/billing", heading: "Billing" },
  { role: "admin", path: "/settings", heading: "Settings" },
  { role: "admin", path: "/settings?tab=features", heading: "Settings" },
  { role: "admin", path: "/settings?tab=prices", heading: "Settings" },
  { role: "admin", path: "/settings?tab=users", heading: "Settings" },
  { role: "admin", path: "/settings?tab=wards", heading: "Settings" },
  { role: "admin", path: "/wards", heading: "Wards and beds" },
  { role: "lab", path: "/", heading: HOME },
  { role: "lab", path: "/lab?tab=sent", heading: "Lab tests" },
  { role: "clinician", path: "/lab", heading: "Lab tests" },
  { role: "pharmacist", path: "/", heading: HOME },
  { role: "receptionist", path: "/appointments?tab=reminders", heading: "Appointments" },
  { role: "cashier", path: "/deposits?tab=not_found", heading: "Deposits" },
  { role: "receptionist", path: "/plans", heading: "Treatment plans" },
  { role: "receptionist", path: "/", heading: HOME },
  { role: "receptionist", path: "/patients", heading: "Patient records" },
  { role: "receptionist", path: "/patients/new", heading: "Register patient" },
  { role: "receptionist", path: "/appointments", heading: "Appointments" },
  { role: "receptionist", path: "/appointments/new?q=Kamara", heading: "Book appointment" },
  { role: "receptionist", path: "/queue", heading: "Front desk" },
  { role: "receptionist", path: "/queue?q=Kamara", heading: "Front desk" },
  { role: "clinician", path: "/my-patients", heading: "My patients" },
  { role: "cashier", path: "/billing", heading: "Billing" },
  { role: "cashier", path: "/billing/new", heading: "New bill" },
  { role: "cashier", path: "/products?q=Kamara", heading: "Product sales" },
  { role: "cashier", path: "/refunds?tab=approved", heading: "Refunds" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 390 || width === 1440) {
        const name = screen.path.replace(/[/?=&]+/g, "-").replace(/-$/, "") || "-home";
        await saveScreenshot(page, testInfo, `clinic-${screen.role}${name}-${width}`);
      }
    }
  });
}

test("a clinician's view of a patient record is accessible and fits", async ({
  page,
}, testInfo) => {
  await signInAs(page, "clinician");
  await open(page, "/patients?q=Kamara");
  await page.getByRole("link", { name: "Kebeh Kamara" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Kebeh Kamara" })).toBeVisible();
  const path = new URL(page.url()).pathname;
  for (const width of widths) {
    await setWidth(page, width);
    await page.goto(path);
    await expect(page.getByRole("note")).toContainText("Allergies: Penicillin");
    await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    if (width === 390 || width === 1440) {
      await saveScreenshot(page, testInfo, `clinic-clinician-patient-${width}`);
    }
  }
});

test("roles without access get 404 for other sections", async ({ page }) => {
  await signInAs(page, "cashier");
  for (const path of ["/queue", "/settings", "/patients/new", "/activity"]) {
    expect((await page.goto(path))?.status()).toBe(404);
  }
  await page.context().clearCookies();
  await signInAs(page, "receptionist");
  for (const path of [
    "/billing",
    "/products",
    "/refunds",
    "/reports",
    "/settings",
    "/my-patients",
  ]) {
    expect((await page.goto(path))?.status()).toBe(404);
  }
  await page.context().clearCookies();
  await signInAs(page, "pharmacist");
  for (const path of [
    "/patients",
    "/appointments",
    "/queue",
    "/billing",
    "/settings",
    "/lab",
    "/activity",
  ]) {
    expect((await page.goto(path))?.status()).toBe(404);
  }
});

test("each role gets its own reports, also by typing the address", async ({ page }) => {
  await signInAs(page, "lab");
  await open(page, "/reports?report=cash");
  await expect(page.getByRole("heading", { level: 2, name: "Lab tests" })).toBeVisible();
  await expect(page.getByLabel("Report").getByRole("option")).toHaveText(["Lab tests"]);
  const file = await page.request.get("/reports/export?report=cash&format=xlsx");
  expect(file.status()).toBe(404);
});

test("the Admin's dashboard changes with the period, and the activity can be searched", async ({
  page,
}) => {
  await signInAs(page, "admin");
  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Billed today" })).toBeVisible();
  await page.getByRole("link", { name: "This month" }).click();
  await expect(page.getByRole("heading", { name: "Billed this month" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Visits per week" })).toBeVisible();

  await open(page, "/activity");
  await page.getByLabel("What").selectOption("sign_ins");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/area=sign_ins/);
});
