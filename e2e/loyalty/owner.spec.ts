// The owner's and managers' screens.
import { expect, test } from "@playwright/test";
import jsQR from "jsqr";
import { confirm, joinAsGuest, open, signInAs } from "./helpers";

test("a waiter gets no guest list, reports, codes or settings (LOY-11)", async ({ page }) => {
  await signInAs(page, "waiter");
  await expect(page).toHaveURL(/\/stamp$/);
  for (const path of ["/guests", "/reports", "/card", "/tables", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  }
  for (const path of ["/reports/export?report=guests&format=xlsx", "/tables/print"]) {
    expect((await page.request.get(path)).status()).toBe(404);
  }
});

test("a manager finds a guest, corrects the details and deletes one for good", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = await browser.newPage({ baseURL });
  const code = await joinAsGuest(guest, "Comfort Weah");
  await signInAs(page, "manager");
  await open(page, `/guests?q=${code}`);
  await page.getByRole("link", { name: "Comfort Weah" }).first().click();
  const form = page.getByRole("form", { name: "Guest details" });
  await form.getByLabel("Name").fill("Comfort T. Weah");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Comfort T. Weah" })).toBeVisible();

  await confirm(page, "Delete this guest", "Delete for good");
  await expect(page).toHaveURL(/\/guests$/);
  await open(page, `/guests?q=${code}`);
  await expect(page.getByText("Nobody found")).toBeVisible();
  // The card is gone from the phone too.
  await open(guest, "/me");
  await expect(guest.getByLabel("Your name")).toBeVisible();
  await guest.context().close();
});

test("the owner sees what a card costs before saving it (LOY-06)", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, "/card");
  const cost = page.getByRole("region", { name: "What a full card costs you" });
  await cost.getByLabel(/Average bill/).fill("14");
  await expect(cost).toContainText("US$120.40");
  await expect(cost).toContainText("14%");
  const first = page.getByRole("group", { name: "Reward 1" });
  await first.getByLabel("Discount in percent").fill("120");
  await expect(first.getByText("Enter 1 to 100")).toBeVisible();
  await page.getByRole("button", { name: "Save the card" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "highlighted" })).toBeVisible();
  await first.getByLabel("Discount in percent").fill("50");
  await page.getByLabel("A reward is valid for").selectOption("60");
  await page.getByRole("button", { name: "Save the card" }).click();
  await expect(page.getByText(/Saved\. New cards use it from now on/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("A reward is valid for")).toHaveValue("60");
  await expect(first.getByLabel("Discount in percent")).toHaveValue("50");
});

test("a manager may try the card but not save it", async ({ page }) => {
  await signInAs(page, "manager");
  await open(page, "/card");
  await expect(page.getByText("Only the owner can change the card.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save the card" })).toHaveCount(0);
});

test("new QR codes are numbered, readable, and open the join page", async ({ page }) => {
  await signInAs(page, "manager");
  await open(page, "/tables");
  const form = page.getByRole("form", { name: "Add QR codes" });
  const name = `Terrace ${Date.now().toString(36)}`;
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("How many").fill("2");
  await form.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText("2 QR codes added.")).toBeVisible();
  const image = page.getByRole("img", { name: `QR code for ${name} 2` });
  await image.scrollIntoViewIfNeeded();
  const shot = (await image.screenshot()).toString("base64");
  const pixels = await page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = data;
    await picture.decode();
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const context = canvas.getContext("2d");
    context?.drawImage(picture, 0, 0);
    const read = context?.getImageData(0, 0, picture.width, picture.height);
    return { data: [...(read?.data ?? [])], width: picture.width, height: picture.height };
  }, `data:image/png;base64,${shot}`);
  const text = jsQR(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)?.data ?? "";
  expect(text).toMatch(/\/t\/[a-z0-9]{10}$/);
  await page.goto(text);
  await expect(page.getByText(`${name} 2`)).toBeVisible();
  const pdf = await page.request.get("/tables/print");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
});

test("reports add up and download as Excel and PDF", async ({ page }) => {
  await signInAs(page, "manager");
  await open(page, "/reports?report=staff&from=2020-01-01&to=2099-01-01");
  await expect(page.getByRole("heading", { name: "Stamps by staff member" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Varney Toe" })).toBeVisible();
  for (const report of ["rewards", "days", "staff", "guests"]) {
    for (const format of ["pdf", "xlsx"]) {
      const file = await page.request.get(`/reports/export?report=${report}&format=${format}`);
      expect(file.status()).toBe(200);
      expect(file.headers()["cache-control"]).toContain("no-store");
    }
  }
});

test("the owner changes the settings and adds a staff member", async ({ page }) => {
  await signInAs(page, "owner");
  await open(page, "/settings");
  await page.getByLabel("Google review link").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Paste the whole link, starting with https://")).toBeVisible();
  await page.getByLabel("Google review link").fill("https://g.page/r/another/review");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await open(page, "/settings?tab=staff");
  const email = `new-${Date.now().toString(36)}@e2e-loyalty.corex.test`;
  const form = page.getByRole("form", { name: "Add a staff member" });
  await form.getByLabel("Name").fill("Nowai Kpan");
  await form.getByLabel("Email").fill(email);
  await form.getByRole("button", { name: "Create the account" }).click();
  await expect(page.getByText(`Account created for ${email}.`)).toBeVisible();
  await expect(page.getByRole("row", { name: /Nowai Kpan/ })).toContainText("Waiter");
});
