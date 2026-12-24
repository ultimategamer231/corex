// Members, families, departments and the list from Excel, as the office uses them.
import { expect, test } from "@playwright/test";
import { open, signInAs, unique } from "./helpers";

test("the secretary adds a member once, with a family and a department", async ({ page }) => {
  const last = `Kesselly${unique()}`;
  await signInAs(page, "secretary");
  await open(page, "/members/new");
  await page.getByLabel("First name").fill("Oretha");
  await page.getByLabel("Last name").fill(last);
  await page.getByLabel("Phone").fill("0770 00 12 34");
  await page.getByRole("button", { name: "Add the member" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Oretha ${last}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "+231 77 000 1234" })).toBeVisible();
  await expect(page.getByText("New", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add a member" }).click();
  const family = page.getByRole("dialog");
  await family.getByLabel("Family member").fill("James Pew");
  await family.getByRole("button", { name: /James Pewee/ }).click();
  await family.getByLabel("They are the").selectOption("husband");
  await family.getByLabel("Oretha is the").selectOption("wife");
  await family.getByRole("button", { name: "Save" }).click();
  await expect(family).toBeHidden();
  await expect(page.getByText(/^Husband, /)).toBeVisible();

  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Department *").selectOption({ label: "Ushers" });
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: "Ushers" })).toBeVisible();

  // The same name again is probably the same person.
  await open(page, "/members/new");
  await page.getByLabel("First name").fill("oretha");
  await page.getByLabel("Last name").fill(last);
  await page.getByRole("button", { name: "Add the member" }).click();
  await expect(page.getByText(/is already a member/)).toBeVisible();
  await page.getByLabel(/somebody else with the same name/).check();
  await page.getByRole("button", { name: "Add the member" }).click();
  await expect(page).toHaveURL(/\/members\/[0-9a-f-]{36}$/);
});

test("an excuse is recorded and ends when the member is back", async ({ page }) => {
  await signInAs(page, "secretary");
  await open(page, "/members?q=Mercy%20Tokpa");
  await page.getByRole("link", { name: "Mercy Tokpa" }).first().click();
  await page.getByRole("button", { name: "Record an excuse" }).click();
  await page.getByRole("dialog").getByLabel("Reason").selectOption("sick");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Excused: sick")).toBeVisible();
  await page.getByRole("button", { name: "Is back" }).click();
  await page.getByRole("button", { name: "Yes, is back" }).click();
  await expect(page.getByText("Excused: sick")).toHaveCount(0);
});

test("members come in from a list, once", async ({ page }) => {
  const tag = unique();
  const file = {
    name: "members.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Name,Contact,Date joined,Ministry",
        `Lorpu Import${tag},0886 5${tag.slice(-5)}1,03/04/2019,Media${tag}`,
        `Sando Import${tag},ask,05/06/2020,`,
        ",0770000000,,",
      ].join("\n"),
    ),
  };
  await signInAs(page, "secretary");
  await open(page, "/members/import");
  await page.getByLabel("Your list").setInputFiles(file);
  await expect(page.getByLabel("Contact")).toHaveValue("phone");
  await expect(page.getByRole("button", { name: /Bring in/ })).toHaveCount(0);
  await page.getByLabel(/in April or in March/).selectOption("day");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("Row 4: there is no name.")).toBeVisible();
  await expect(page.getByText(`New departments: Media${tag}`)).toBeVisible();
  await page.getByRole("button", { name: "Bring in 2 people" }).click();
  await expect(page.getByText(/2 people added/)).toBeVisible();

  await open(page, `/members?q=Import${tag}`);
  await expect(page.getByRole("link", { name: `Lorpu Import${tag}` }).first()).toBeVisible();
  await expect(page.getByText("Apr 2019").first()).toBeVisible();

  await open(page, "/members/import");
  await page.getByLabel("Your list").setInputFiles(file);
  await page.getByLabel(/in April or in March/).selectOption("day");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText("Already there").locator("..")).toContainText("2");
  await expect(page.getByRole("button", { name: /Bring in/ })).toHaveCount(0);
});

test("the cards are a PDF for the office only", async ({ page }) => {
  await signInAs(page, "secretary");
  const cards = await page.request.get("/members/cards");
  expect(cards.headers()["content-type"]).toBe("application/pdf");
  expect((await cards.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.context().clearCookies();
  await signInAs(page, "usher");
  expect((await page.request.get("/members/cards")).status()).toBe(404);
});

test("a department head sees their own department only (CHU-05)", async ({ page }) => {
  await signInAs(page, "dept-head");
  await page.getByRole("link", { name: "My department" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Choir" })).toBeVisible();
  await expect(page.getByText("Grace Toe").first()).toBeVisible();
  await expect(page.getByText("Joseph Flomo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a member" })).toHaveCount(0);
  await open(page, "/members");
  await expect(page.getByRole("heading", { level: 1, name: "Members" })).toHaveCount(0);
});
