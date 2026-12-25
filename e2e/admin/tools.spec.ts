// The people with a free account of Corex Tools (SPEC-ADMIN.md 8.4), on the fixture's three.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations, setWidth } from "../helpers";
import { open, OWNER_STATE } from "./helpers";

test.use({ storageState: OWNER_STATE });
test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

test("people are counted, filtered and exported; the log has no names (ACC-08, ACC-09)", async ({
  page,
}) => {
  await setWidth(page, 1440);
  await open(page, "/tools");
  const table = page.getByRole("region", { name: "Accounts" });
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(page.getByRole("link", { name: "Said yes 2" })).toBeVisible();

  await page.getByRole("link", { name: "Said yes 2" }).click();
  await expect(page).toHaveURL(/news=yes/);
  await page.getByLabel("First tool").selectOption("invoices");
  await page
    .getByRole("form", { name: "Search accounts" })
    .getByRole("button", { name: "Search" })
    .click();
  await expect(page).toHaveURL(/tool=invoices/);
  await expect(table.getByText("Comfort Gaye")).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(2);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const csv = await readFile((await (await download).path()) ?? "", "utf8");
  expect(csv).toMatch(
    /Comfort Gaye,comfort@goldenthread\.example,Yes,.*,Invoices,https:\/\/tools\.[\w.]+\/stop#[0-9a-f-]{36}/,
  );
  expect(csv).not.toContain("Martha");

  await open(page, "/activity?area=system");
  await expect(page.getByText("Exported 1 Corex Tools account to CSV")).toBeVisible();
  await expect(page.getByText("Comfort")).toHaveCount(0);
});

test("an account is deleted for somebody who asked (ACC-05, ACC-09)", async ({ page }) => {
  await setWidth(page, 390);
  await open(page, "/tools?q=e.tamba@");
  await page.getByRole("button", { name: "Delete the account of Edwin Tamba" }).click();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText("Nobody matches")).toBeVisible();
  await open(page, "/activity?area=system");
  await expect(page.getByText("Deleted a Corex Tools account")).toBeVisible();
  await expect(page.getByText("Tamba")).toHaveCount(0);
});

test("the export is closed without a sign-in", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const answer = await context.request.get(`${baseURL}/tools/export`, { maxRedirects: 0 });
  expect(answer.status()).not.toBe(200);
  expect(await answer.text()).not.toContain("@");
  await context.close();
});
