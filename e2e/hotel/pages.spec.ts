// Every Hotel screen: accessibility, layout and touch targets at every width.
import { expect, test } from "@playwright/test";
import { look, lookAtForms, open, type Role, signInAs } from "./helpers";

const screens: { role: Role; path: string; heading: string | RegExp }[] = [
  { role: "admin", path: "/", heading: /^Good (morning|afternoon|evening),/ },
  { role: "admin", path: "/prices", heading: "Rooms and prices" },
  { role: "manager", path: "/prices", heading: "Rooms and prices" },
  { role: "admin", path: "/settings", heading: "Settings" },
  { role: "admin", path: "/settings?tab=features", heading: "Settings" },
  { role: "admin", path: "/settings?tab=times", heading: "Settings" },
  { role: "admin", path: "/settings?tab=users", heading: "Settings" },
];

for (const screen of screens) {
  test(`${screen.role} ${screen.path} is accessible and fits`, async ({ page }, testInfo) => {
    await signInAs(page, screen.role);
    await open(page, screen.path);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
    await look(page, testInfo, `${screen.role}${screen.path.replace(/[/?=]+/g, "-")}`);
  });
}

test("the forms of rooms and prices are accessible and fit", async ({ page }, testInfo) => {
  await signInAs(page, "admin");
  await open(page, "/prices");
  await lookAtForms(page, testInfo, [
    "Add a room type",
    "Add rooms",
    "Change Standard",
    "Add a season",
    "Change room 101",
  ]);
});
