// Pledges and expenses in the browser (docs/church-plan.md, CHU-12 and CHU-13).
import { type Browser, expect, type Page, test } from "@playwright/test";
import { open, type Role, signInAs, unique } from "./helpers";

async function personIn(browser: Browser, role: Role): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, role);
  return page;
}

/** A picture of 3000 by 200 pixels, made in the page like a camera would send it. */
async function bigPhoto(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 200;
    canvas.getContext("2d")?.fillRect(0, 0, 900, 90);
    return canvas.toDataURL("image/png");
  });
  return Buffer.from(url.split(",")[1] ?? "", "base64");
}

test("what is left of a pledge follows the gifts by itself (CHU-12)", async ({ browser }) => {
  test.setTimeout(60_000);
  const [treasurer, pastor] = await Promise.all([
    personIn(browser, "treasurer"),
    personIn(browser, "admin"),
  ]);
  await open(treasurer, "/pledges");
  await treasurer.getByRole("button", { name: "Add a pledge" }).click();
  const dialog = treasurer.getByRole("dialog");
  await dialog.getByLabel("Member", { exact: true }).fill("mercy");
  await dialog.getByRole("button", { name: /Mercy/ }).click();
  await dialog.getByLabel("What they promise").fill("80");
  await dialog.getByLabel("Currency").selectOption("USD");
  await dialog.getByRole("button", { name: "Save and next" }).click();
  await expect(dialog.getByText("Saved.")).toBeVisible();
  await treasurer.keyboard.press("Escape");
  const row = treasurer.getByRole("row", { name: /Mercy/ });
  await expect(row).toContainText("Not started");

  await open(treasurer, "/giving/payments");
  await treasurer.getByRole("button", { name: "Add a payment" }).click();
  await dialog.getByLabel("Member", { exact: true }).fill("mercy");
  await dialog.getByRole("button", { name: /Mercy/ }).click();
  await dialog.getByRole("combobox", { name: /^For/ }).selectOption({ label: "Building fund" });
  await dialog.getByLabel("Amount").fill("30");
  await dialog.getByLabel("Currency").selectOption("USD");
  await dialog.getByLabel("Paid with").selectOption({ label: "Bank" });
  await dialog.getByLabel(/^Number/).fill(`PL-${unique()}`);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await open(treasurer, "/pledges");
  await expect(row).toContainText("US$50.00");

  // The pastor sees how much, and not who (CHU-14).
  await open(pastor, "/pledges");
  await expect(pastor.getByText("stays with the treasurer")).toBeVisible();
  await expect(pastor.getByRole("main")).not.toContainText("Mercy");
  expect(await (await pastor.request.get("/pledges")).text()).not.toContain("Mercy");
});

test("one person asks, a pastor approves, then it is paid with its receipt (CHU-13)", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const [treasurer, pastor, secretary] = await Promise.all([
    personIn(browser, "treasurer"),
    personIn(browser, "admin"),
    personIn(browser, "secretary"),
  ]);
  const what = `Roof nails ${unique()}`;
  await open(treasurer, "/expenses");
  await treasurer.getByRole("button", { name: "Ask for an expense" }).click();
  const dialog = treasurer.getByRole("dialog");
  await dialog.getByLabel("What for").fill(what);
  await dialog.getByLabel("Amount").fill("45");
  await dialog.getByLabel("Currency").selectOption("USD");
  await dialog.getByLabel("Photo of the receipt").setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: await bigPhoto(treasurer),
  });
  await dialog.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(treasurer).toHaveURL(/\/expenses\/[0-9a-f-]{36}$/);
  await expect(treasurer.getByRole("heading", { name: what })).toBeVisible();
  // Whoever asked has no way to approve or pay it.
  for (const name of ["Approve", "Write down the payment"])
    await expect(treasurer.getByRole("button", { name })).toHaveCount(0);

  // The photo is small now, and only for those who see the expense.
  const photo = await treasurer.getByRole("link", { name: "Open photo" }).getAttribute("href");
  const picture = await treasurer.request.get(photo ?? "");
  expect(picture.headers()["content-type"]).toBe("image/jpeg");
  expect((await picture.body()).length).toBeLessThan(200_000);
  const refused = await secretary.request.get(photo ?? "");
  expect(refused.headers()["content-type"]).not.toContain("image");

  const path = new URL(treasurer.url()).pathname;
  await open(pastor, path);
  await expect(pastor.getByRole("link", { name: /^Expenses.*waiting for you/ })).toBeVisible();
  await pastor.getByRole("button", { name: "Approve" }).click();
  await pastor.getByRole("button", { name: "Approve it" }).click();
  await expect(pastor.getByRole("button", { name: "Refuse after all" })).toBeVisible();

  await open(treasurer, path);
  await treasurer.getByRole("button", { name: "Write down the payment" }).click();
  await dialog.getByLabel("Paid, in US dollars").fill("46");
  await dialog.getByRole("button", { name: "It is paid" }).click();
  await expect(dialog.getByText("more than what was approved")).toBeVisible();
  await dialog.getByLabel("Paid, in US dollars").fill("42.50");
  await dialog.getByRole("button", { name: "It is paid" }).click();
  await expect(dialog).toBeHidden();
  await expect(treasurer.getByText("Approved: US$45.00")).toBeVisible();

  const file = await treasurer.request.get("/expenses/export");
  expect(file.headers()["content-disposition"]).toMatch(/expenses-\d{4}-\d{2}\.xlsx/);
  await open(secretary, "/expenses");
  await expect(secretary).not.toHaveURL(/expenses/);
});
