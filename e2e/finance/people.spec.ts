// People and packages in a client's own system: an outside accountant with a last day (FIN-44),
// hiding a part nobody uses (FIN-46), and what was taken out as a file.
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { open, signInAs } from "./helpers";

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("the Owner lets an outside accountant read until a day", async ({ page, browser }) => {
  const name = `Reader ${randomUUID().slice(0, 6)}`;
  const email = `${name.replace(" ", ".").toLowerCase()}@e2e-finance.corex.test`;
  await signInAs(page, "owner");
  await open(page, "/settings/people");
  const form = page.getByRole("form", { name: "Add a person" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Email").fill(email);
  await expect(form.getByLabel("Last day")).toHaveCount(0);
  await form.getByLabel("Role").selectOption({ label: "Auditor" });
  // Three years are too long: nothing is made, so no password is lost.
  await form.getByLabel("Last day").fill(inDays(1100));
  await form.getByRole("button", { name: "Create the account" }).click();
  await expect(form.getByText("Choose the last day").first()).toBeVisible();
  await form.getByLabel("Last day").fill(inDays(60));
  await form.getByRole("button", { name: "Create the account" }).click();
  const made = await form.getByText(/^Account created/).textContent();
  const password = /First password: (\S+)\. It is/.exec(made ?? "")?.[1] ?? "";

  const other = await browser.newContext();
  const theirs = await other.newPage();
  await open(theirs, "/login");
  await theirs.getByLabel("Email").fill(email);
  await theirs.getByLabel("Password").fill(password);
  await theirs.getByRole("button", { name: "Sign in" }).click();
  await expect(theirs.getByRole("heading", { level: 1, name: "The books" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(theirs.getByText(/^You can read these books until /)).toBeVisible();
  await expect(theirs.getByRole("button", { name: /^New$/ })).toHaveCount(0);
  // Single salaries only when the Owner shows them.
  expect((await theirs.goto("/payroll/employees"))?.status()).toBe(404);

  await open(page, "/settings/people");
  const list = page.getByRole("region", { name: "People" });
  const row = list.getByRole("row", { name });
  for (let i = 0; i < 9 && !(await row.isVisible()); i++) {
    await page.getByRole("link", { name: /^Next/ }).click();
    await page.waitForLoadState("networkidle");
  }
  await row.getByRole("button", { name: "Change the last day" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Last day").fill(inDays(5));
  await dialog.getByLabel("Shows what single people earn").selectOption({ label: "Yes" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(row.getByText(/sees salaries/)).toBeVisible();
  expect((await theirs.goto("/payroll/employees"))?.status()).toBe(200);

  await row.getByRole("button", { name: /^Stop access/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop access" }).click();
  await expect(row.getByText("Stopped")).toBeVisible();
  await theirs.goto("/journal");
  await expect(theirs).toHaveURL(/\/login/);
  await other.close();
});

test("a part the Owner hides leaves the menu for everybody, and comes back", async ({
  page,
  browser,
}) => {
  await signInAs(page, "owner");
  const other = await browser.newContext();
  const accountant = await other.newPage();
  await signInAs(accountant, "accountant");
  await open(page, "/settings/package");
  // On a second try it can still be hidden.
  const press = async (button: "Hide" | "Use again") => {
    await page.getByRole("button", { name: new RegExp(`^${button} ?: Payroll$`) }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  if (await page.getByText("Hidden", { exact: true }).isVisible()) await press("Use again");
  await press("Hide");
  await expect(page.getByText("Hidden", { exact: true })).toBeVisible();
  await open(accountant, "/");
  await expect(accountant.getByRole("link", { name: "Payroll", exact: true })).toHaveCount(0);
  expect((await accountant.goto("/payroll"))?.status()).toBe(404);
  await press("Use again");
  // Payroll and paying.
  await expect(page.getByText("In use", { exact: true })).toHaveCount(2);
  expect((await accountant.goto("/payroll"))?.status()).toBe(200);
  await other.close();
});

test("a file somebody takes out is in the history before they have it", async ({ page }) => {
  await signInAs(page, "accountant");
  await open(page, "/journal");
  await page.getByRole("button", { name: "Excel" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("dialog").getByRole("button", { name: "Download" }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^journal-.*\.xlsx$/);
  // The accountant does not see the history; the Owner does.
  expect((await page.goto("/history"))?.status()).toBe(404);
  await page.context().clearCookies();
  await signInAs(page, "owner");
  await open(page, "/history?area=files");
  const first = page
    .getByRole("region", { name: "Who did what" })
    .getByRole("row")
    .filter({ hasText: "Journal" })
    .first();
  await expect(first).toContainText("Prince Kollie");
  await expect(first).toContainText("Taken out");
  await expect(first).toContainText("Excel");
});
