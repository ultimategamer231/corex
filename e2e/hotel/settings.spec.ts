// Settings, features, rooms and prices: only the Owner changes them (HOT-10, HOT-14, HOT-16).
import { expect, test } from "@playwright/test";
import { open, ROLES, signInAs, switchTo, unique } from "./helpers";

test("only the Owner opens the settings, and nobody of the house sees prices", async ({ page }) => {
  for (const role of ROLES.filter((r) => r !== "admin")) {
    await switchTo(page, role);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
    await open(page, "/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toHaveCount(0);
    await open(page, "/prices");
    await expect(page.getByRole("heading", { level: 1, name: "Rooms and prices" })).toHaveCount(
      role === "manager" ? 1 : 0,
    );
    // The Manager reads the prices, and changes nothing.
    await expect(page.getByRole("button", { name: /^(Add|Change|Remove)/ })).toHaveCount(0);
  }
});

test("the Owner adds a user, gives a second role and suspends it", async ({ page }) => {
  const name = `Test Person ${unique()}`;
  await signInAs(page, "admin");
  await open(page, "/settings?tab=users");
  const add = page.getByRole("form", { name: "Add a user" });
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Email").fill(`desk-${unique()}@e2e-hotel.corex.test`);
  await add.getByLabel("Role").selectOption({ label: "Front desk" });
  await add.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByText(/Temporary password:/)).toBeVisible();

  const second = page.getByRole("form", { name: "Give a second role" });
  await second.getByLabel("Person").selectOption({ label: name });
  await second.getByLabel("Second role").selectOption({ label: "Restaurant" });
  await second.getByRole("button", { name: "Give the role" }).click();
  await expect(page.getByText(`${name} is now also Restaurant.`)).toBeVisible();

  await page.getByRole("button", { name: `Suspend ${name}, Front desk` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByRole("button", { name: `Restore ${name}, Front desk` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Suspend ${name}, Restaurant` })).toBeVisible();
});

test("a feature is switched off and on again; one that is not bought asks Corex", async ({
  page,
}) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=features");
  const ids = page.getByRole("switch", { name: "ID number at check-in" });
  await expect(ids).toHaveAttribute("aria-checked", "false");
  await ids.click();
  await expect(ids).toHaveAttribute("aria-checked", "true");
  // The switch moves at once and is busy until it is saved.
  await expect(ids).toHaveAttribute("aria-busy", "false");
  await page.reload();
  await expect(ids).toHaveAttribute("aria-checked", "true");
  await ids.click();
  await expect(ids).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("link", { name: /Ask Corex about SMS messages/ })).toBeVisible();
});

test("the Owner adds a type with a floor of rooms, and a season", async ({ page }) => {
  const id = unique().slice(-4);
  await signInAs(page, "admin");
  await open(page, "/prices");
  await page.getByRole("button", { name: "Add a room type" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(`Suite ${id}`);
  await dialog.getByLabel("A night").fill("120");
  await dialog.getByLabel("Weekend night").fill("135.50");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row").filter({ hasText: `Suite ${id}` });
  await expect(row).toContainText("US$120.00");
  await expect(row).toContainText("US$135.50");
  await expect(row).toContainText("No day use");

  await page.getByRole("button", { name: "Add rooms" }).click();
  await dialog.getByLabel("Room type").selectOption({ label: `Suite ${id}` });
  await dialog.getByLabel("Floor").fill("9");
  // 101 exists already: nothing is added.
  await dialog.getByLabel("Room numbers").fill(`101, S${id}`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    dialog.getByText("These rooms exist already: 101. Nothing was added."),
  ).toBeVisible();
  await dialog.getByLabel("Room numbers").fill(`S${id}, T${id}`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("2 rooms");

  await page.getByRole("button", { name: `Remove room T${id}` }).click();
  await dialog.getByRole("button", { name: "Remove the room" }).click();
  await expect(row).toContainText("1 room");

  await page.getByRole("button", { name: "Add a season" }).click();
  const year = 2040 + (Number(id) % 900);
  await dialog.getByLabel("Name").fill(`Season ${id}`);
  await dialog.getByLabel("First night").fill(`${year}-07-24`);
  await dialog.getByLabel("Last night").fill(`${year}-07-27`);
  await dialog.getByLabel("Percent").fill("10");
  await dialog.getByLabel("More or less than the usual price").selectOption({ label: "Less" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("listitem").filter({ hasText: `Season ${id}` })).toContainText(
    "10% less",
  );
});

test("the Owner changes the times and the limits", async ({ page }) => {
  await signInAs(page, "admin");
  await open(page, "/settings?tab=times");
  const limits = page.getByRole("form", { name: "Limits" });
  await limits.getByLabel("Front desk, discount in %").fill("30");
  await limits.getByRole("button", { name: "Save the limits" }).click();
  await expect(limits.getByText("The front desk cannot give more than the Manager.")).toBeVisible();
  await limits.getByLabel("Front desk, discount in %").fill("5");
  await limits.getByRole("button", { name: "Save the limits" }).click();
  await expect(limits.getByText("Saved.")).toBeVisible();
  const times = page.getByRole("form", { name: "Times" });
  await times.getByRole("button", { name: "Save the times" }).click();
  await expect(times.getByText("Saved.")).toBeVisible();
});
