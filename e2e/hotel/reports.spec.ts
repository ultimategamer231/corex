// Reports and the activity log (H12): what each role may open, the files, and the words.
import { expect, test } from "@playwright/test";
import { look, open, signInAs, switchTo, unique } from "./helpers";

const TABS = [
  ["rooms", "By room type"],
  ["money", "Money received"],
  ["expenses", "Expenses by kind"],
] as const;

test("the Manager reads the reports and takes them along as files", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "manager");
  await open(page, "/reports");
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  const table = page.getByRole("region", { name: "By room type", exact: true }).last();
  await expect(table.getByRole("row").filter({ hasText: "Together" })).toContainText("US$");
  await expect(page.getByText("Hotels say occupancy")).toBeVisible();
  await look(page, testInfo, "reports-rooms");

  for (const [report, title] of TABS) {
    await open(page, `/reports?report=${report}`);
    await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
    for (const [format, type] of [
      ["PDF", "application/pdf"],
      ["Excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ] as const) {
      const href = await page.getByRole("link", { name: format, exact: true }).getAttribute("href");
      const file = await page.request.get(href ?? "");
      expect(file.status()).toBe(200);
      expect(file.headers()["content-type"]).toContain(type);
      expect((await file.body()).length).toBeGreaterThan(1000);
    }
  }
});

test("every table of every report is accessible and fits", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await signInAs(page, "admin");
  for (const query of [
    "report=rooms&part=nights",
    "report=money&part=days",
    "report=money&part=sold",
    "report=money&part=food",
    "report=money&part=off",
    "report=unpaid",
    "report=expenses&part=list",
    "report=closed",
    "report=companies",
    "report=halls",
  ]) {
    await open(page, `/reports?${query}`);
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await look(page, testInfo, `reports-${query.replace(/\W+/g, "-")}`);
  }
});

test("dates are chosen, and a report for other days says which", async ({ page }) => {
  await signInAs(page, "manager");
  await open(page, "/reports?report=money&part=sold");
  await page.getByLabel("From").fill("2026-01-05");
  await page.getByLabel("Until").fill("2026-01-09");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText("5 to 9 January 2026").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing in these days" })).toBeVisible();
  await expect(page).toHaveURL(/part=sold/);
});

test("the front desk, the house and the restaurant see no reports (section 3)", async ({
  page,
}) => {
  test.slow();
  await signInAs(page, "front-desk");
  for (const role of ["front-desk", "housekeeper", "restaurant"] as const) {
    if (role !== "front-desk") await switchTo(page, role);
    for (const path of ["/reports", "/reports/export?report=rooms&part=types&format=xlsx"]) {
      const answer = await page.request.get(path, { maxRedirects: 0 });
      expect(answer.status(), `${role} ${path}`).not.toBe(200);
    }
    await open(page, "/reports");
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toHaveCount(0);
  }
  // The activity log is the Owner's alone.
  await switchTo(page, "manager");
  await open(page, "/activity");
  await expect(page.getByRole("heading", { level: 1, name: "Staff activity" })).toHaveCount(0);
});

test("the Owner reads who did what, and narrows it", async ({ page }, testInfo) => {
  test.slow();
  const what = `Candles ${unique()}`;
  await signInAs(page, "front-desk");
  await open(page, "/expenses");
  await page.getByRole("button", { name: "Ask for an expense" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /^What for/ }).fill(what);
  await dialog.getByRole("textbox", { name: /^Amount/ }).fill("4");
  await dialog.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(dialog).toBeHidden();

  await switchTo(page, "admin");
  await open(page, "/activity");
  const entry = page.getByRole("listitem").filter({ hasText: what });
  await expect(entry).toContainText(`Lela Johnson asked for US$4.00 for ${what}`);
  await look(page, testInfo, "activity");
  await page.getByLabel("What").selectOption({ label: "Restaurant" });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/area=food/);
  await expect(entry).toHaveCount(0);
  await page.getByLabel("What").selectOption({ label: "Sign-ins" });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText("signed in").first()).toBeVisible();
});
