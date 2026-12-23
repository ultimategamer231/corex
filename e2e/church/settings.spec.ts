// The head pastor's settings: church details, users and the limit on branches.
import { expect, test } from "@playwright/test";
import { open, signInAs, unique } from "./helpers";

test("only the head pastor opens the settings", async ({ page }) => {
  for (const role of ["pastor", "secretary", "treasurer", "usher", "dept-head"] as const) {
    await signInAs(page, role);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
    await open(page, "/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toHaveCount(0);
    await page.context().clearCookies();
  }
});

test("the head pastor adds a user, gives a second role and suspends it", async ({ page }) => {
  const name = `Test Usher ${unique()}`;
  await signInAs(page, "admin");
  await open(page, "/settings?tab=users");
  const add = page.getByRole("form", { name: "Add a user" });
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Email").fill(`usher-${unique()}@e2e-church.corex.test`);
  await add.getByLabel("Role").selectOption({ label: "Usher" });
  await add.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByText(/Temporary password:/)).toBeVisible();
  // One branch: nothing about branches is asked.
  await expect(page.getByText("Works in")).toHaveCount(0);

  const second = page.getByRole("form", { name: "Give a second role" });
  await second.getByLabel("Person").selectOption({ label: name });
  await second.getByLabel("Second role").selectOption({ label: "Department head" });
  await second.getByRole("button", { name: "Give the role" }).click();
  await expect(page.getByText(`${name} is now also Department head.`)).toBeVisible();

  await page.getByRole("button", { name: `Suspend ${name}, Usher` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("button", { name: `Restore ${name}, Usher` })).toBeVisible();
  await expect(
    page.getByRole("button", { name: `Suspend ${name}, Department head` }),
  ).toBeVisible();
});

test("branches are ordered from Corex", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=branches");
  await expect(page.getByText(/Ask Corex to add one/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a branch" })).toHaveCount(0);
});

test("a church with one branch never sees the word outside its settings (CHU-19)", async ({
  page,
}) => {
  await signInAs(page, "admin");
  for (const path of [
    "/",
    "/members",
    "/members?q=Grace",
    "/attendance",
    "/reports",
    "/expenses",
  ]) {
    await open(page, path);
    await expect(page.getByRole("main")).not.toContainText(/branch/i);
  }
  await page.goto("/members?q=Grace");
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Grace Toe" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(/branch/i);
  await page.goto("/members/moves");
  await expect(page.getByRole("heading", { name: "Moving to another branch" })).toHaveCount(0);
});
