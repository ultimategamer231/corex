// A church with three branches: who sees which one, looking at one or all, and moving a
// member (docs/church-plan.md, CHU-19 and CHU-20).
import { expect, test } from "@playwright/test";
import { open } from "../church/helpers";
import { choose, signInAs, switcher } from "./helpers";

test("the head pastor sees all branches together or one by one (CHU-19)", async ({ page }) => {
  await signInAs(page, "admin");
  await expect(page.getByRole("heading", { level: 1, name: "All branches" })).toBeVisible();
  const table = page.getByRole("region", { name: "Branches" });
  await expect(table.getByRole("row")).toHaveCount(4);
  const sinkor = table.getByRole("row", { name: /Sinkor/ });
  await expect(sinkor).toContainText("Philip Wonleh");
  await expect(sinkor).toContainText("$40.00");
  await expect(sinkor).toContainText("L$5,000.00");
  await expect(sinkor).toContainText("Count waiting");

  await open(page, "/members");
  await expect(page.getByRole("link", { name: "Grace Toe" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Esther Kollie" }).first()).toBeVisible();
  await choose(page, "Sinkor");
  await expect(page.getByRole("link", { name: "Grace Toe" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Esther Kollie" }).first()).toBeVisible();
  // It is remembered on every page.
  await open(page, "/");
  await expect(
    page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening),/ }),
  ).toBeVisible();
  await expect(page.getByText(/, Sinkor$/)).toBeVisible();
  await choose(page, "All branches");
  await expect(page.getByRole("heading", { level: 1, name: "All branches" })).toBeVisible();
  // The name in the table opens that branch.
  await page
    .getByRole("region", { name: "Branches" })
    .getByRole("button", { name: "Gbarnga" })
    .click();
  await expect(switcher(page)).toHaveText(/Gbarnga$/);
});

test("page five of one branch does not stay open for another", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/members?show=away&page=5");
  await choose(page, "Paynesville");
  await expect(page).toHaveURL(/\/members\?show=away$/);
});

test("somebody with one branch has nothing to choose and sees only that one", async ({ page }) => {
  await signInAs(page, "sinkor-secretary");
  await expect(switcher(page)).toHaveCount(0);
  await open(page, "/members");
  await expect(page.getByRole("link", { name: "Esther Kollie" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Grace Toe" })).toHaveCount(0);
  await open(page, "/reports");
  const reports = page.getByRole("navigation", { name: "Reports" });
  await expect(reports.getByRole("link", { name: /^Attendance/ })).toBeVisible();
  await expect(reports.getByRole("link", { name: /^Branches/ })).toHaveCount(0);
});

test("a choice left in the browser by somebody else changes nothing", async ({ page }) => {
  await signInAs(page, "admin");
  await choose(page, "Gbarnga");
  await page.context().clearCookies({ name: /^sb-/ });
  await signInAs(page, "sinkor-secretary");
  await open(page, "/members");
  await expect(page.getByRole("link", { name: "Esther Kollie" }).first()).toBeVisible();
});

test("the branch somebody goes to accepts them, and gets their history (CHU-20)", async ({
  page,
}) => {
  await signInAs(page, "sinkor-secretary");
  await page.getByRole("link", { name: /1 member wants to move here/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Moving to another branch" }),
  ).toBeVisible();
  // Before they come, only their name.
  await expect(page.getByRole("link", { name: "James Pewee" })).toHaveCount(0);
  // The one who wants to leave Sinkor waits for Gbarnga.
  const leaving = page.getByRole("listitem").filter({ hasText: "Hawa Sirleaf" });
  await expect(leaving).toContainText("Gbarnga to accept");
  await expect(leaving.getByRole("button", { name: /Accept/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Accept James Pewee" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText(/^Moved /)).toBeVisible();
  await page.getByRole("link", { name: "James Pewee" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "James Pewee" })).toBeVisible();
  await expect(page.getByText("Moved from Paynesville to Sinkor")).toBeVisible();
  await expect(page.getByText(/services in Paynesville/)).toBeVisible();
  // Nobody asks where they were on Sundays before they came.
  await expect(page.getByText(/Missed .* in a row/)).toHaveCount(0);
});

test("a move is asked on the member's page and can be taken back", async ({ page }) => {
  await signInAs(page, "secretary");
  await open(page, "/members?q=Grace");
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await page.getByRole("button", { name: "Move to another branch" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Ask the other branch" }).click();
  await expect(dialog.getByText("Choose a branch")).toBeVisible();
  // Their own branch is not a choice.
  await expect(dialog.getByRole("option")).toHaveText(["Choose", "Gbarnga", "Sinkor"]);
  await dialog.getByLabel(/^Moves to/).selectOption({ label: "Gbarnga" });
  await dialog.getByLabel("Their family in this branch goes along").check();
  await dialog.getByRole("button", { name: "Ask the other branch" }).click();
  await expect(page.getByText("Gbarnga to accept")).toBeVisible();
  await expect(page.getByRole("button", { name: "Move to another branch" })).toHaveCount(0);

  await open(page, "/members/moves");
  for (const name of ["Grace Toe", "Daniel Toe"]) {
    await page.getByRole("button", { name: `Take back the move of ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Take back" }).click();
    await expect(page.getByRole("button", { name: `Take back the move of ${name}` })).toHaveCount(
      0,
    );
  }
});

test("branches are compared, and a paper says which one it is about", async ({ page }) => {
  await signInAs(page, "treasurer");
  await expect(page.getByRole("heading", { level: 1, name: "All my branches" })).toBeVisible();
  await page.getByRole("link", { name: "Compare months" }).click();
  const report = page.getByRole("region", { name: /Branches by month/ });
  await expect(report.getByRole("row", { name: /Gbarnga/ }).first()).toBeVisible();
  await open(page, "/reports?report=giving");
  await expect(page.getByText(/, all branches$/)).toBeVisible();
  await choose(page, "Sinkor");
  await expect(page.getByText(/, Sinkor$/)).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: /Excel/ }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/giving-by-month.*\.xlsx$/);
});

test("a branch with members cannot be closed", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=branches");
  await expect(page.getByRole("button", { name: "Close Paynesville" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close Sinkor" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Close the branch" }).click();
  await expect(dialog.getByText(/still members in this branch/)).toBeVisible();
});

test("a new member needs a branch while all are open", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/members/new");
  await page.getByLabel("First name").fill("Nowhere");
  await page.getByLabel("Last name").fill("Yet");
  await page.getByRole("button", { name: "Add the member" }).click();
  await expect(page.getByText(/Choose a branch/).first()).toBeVisible();
  await choose(page, "Gbarnga");
  await open(page, "/members/new");
  await expect(page.getByLabel(/^Branch \*/)).toHaveCount(0);
});
