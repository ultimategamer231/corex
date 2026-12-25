// The staff screens at the counter: rewards, one stamp a day, cancelling, and stamps saved
// without internet.
import { expect, test } from "@playwright/test";
import { outboxItems } from "../helpers";
import { find, joinAsGuest, open, signInAs } from "./helpers";

test("the 5th visit is half price, works once, and can be taken back (LOY-04, LOY-05, LOY-07)", async ({
  page,
}) => {
  await signInAs(page, "waiter");
  await open(page, "/redeem");
  await find(page, "0770001234"); // Mary Kollie has four stamps
  const form = page.getByRole("form", { name: "Give the reward" });
  await expect(form.getByRole("radio", { name: /50% off/ })).toBeChecked();
  await form.getByLabel(/Bill amount/).fill("24");
  await expect(form.getByText("Mary pays")).toBeVisible();
  await expect(form).toContainText("US$12.00");
  // The owner's limit of US$15.00.
  await form.getByLabel(/Bill amount/).fill("100");
  await expect(form).toContainText("US$85.00");
  await form.getByRole("button", { name: /Use the reward/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Mary pays US$85.00." })).toBeVisible();

  await find(page, "0770001234");
  await expect(page.getByText("Mary already has today's stamp.")).toBeVisible();

  await open(page, "/today");
  // The newest one: a second try of this test finds the cancelled one below it.
  const row = page.getByRole("listitem").filter({ hasText: "Mary Kollie" }).first();
  await expect(row).toContainText("5th stamp");
  await expect(row).toContainText("US$15.00 off");
  await row.getByRole("button", { name: "Cancel" }).click();
  await page
    .getByRole("dialog")
    .getByLabel(/Reason/)
    .fill("Wrong table");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel the stamp" }).click();
  await expect(row.getByText("Cancelled")).toBeVisible();
  await open(page, "/redeem");
  await find(page, "0770001234");
  await expect(page.getByRole("radio", { name: /50% off/ })).toBeVisible();
});

test("a birthday treat is given without a new stamp", async ({ page }) => {
  await signInAs(page, "waiter");
  await open(page, "/redeem");
  await find(page, "0550007785"); // Kebeh Zaza
  const treat = page.getByRole("form", { name: "Birthday treat: Free dessert" });
  await treat.getByRole("button", { name: "Give it" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Free dessert given to Kebeh." }),
  ).toBeVisible();
  await find(page, "0550007785");
  await expect(treat).toHaveCount(0);
  await expect(page.getByText("Kebeh has no reward for today.")).toBeVisible();
});

test("a small bill, a wrong code and an unknown number are explained (LOY-03)", async ({
  page,
}) => {
  await signInAs(page, "waiter");
  await open(page, "/stamp");
  const code = page.getByLabel("Guest's code or phone number");
  const search = page.getByRole("button", { name: "Find", exact: true });
  await code.fill("hello");
  await search.click();
  await expect(page.getByRole("alert").first()).toContainText("Enter a code like MK-7K24");
  await code.fill("ZZ-9999");
  await search.click();
  await expect(page.getByRole("alert").first()).toContainText("No guest has this code");
  await find(page, "0770005521");
  await page.getByLabel(/Bill amount/).fill("2");
  await page.getByRole("button", { name: "Add the stamp" }).click();
  await expect(page.getByText("This bill is below the smallest bill for a stamp.")).toBeVisible();
});

test("staff add a guest who has no smartphone", async ({ page }) => {
  await signInAs(page, "waiter");
  await open(page, "/stamp/new");
  await page.getByLabel("Name").fill("Old Pa Flomo");
  await page.getByLabel("Phone number").fill("0881112223");
  await page.getByRole("button", { name: "Add the guest" }).click();
  await expect(page.getByText(/Old Pa Flomo is added\. Their code is OF-/)).toBeVisible();
});

test("a stamp saved without internet reaches the card once", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const guest = await browser.newPage({ baseURL });
  const code = await joinAsGuest(guest, "Lorpu Kpadeh");
  await signInAs(page, "waiter");
  await open(page, "/stamp");
  await context.setOffline(true);
  await page.getByLabel("Guest's code or phone number").fill(code.toLowerCase());
  await page.getByLabel(/Bill amount/).fill("12.50");
  await page.getByRole("button", { name: "Save the stamp" }).click();
  await expect(page.getByText(`Stamp for ${code} saved on this device.`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Waiting to be added" })).toContainText(code);
  await context.setOffline(false);
  await expect.poll(() => outboxItems(page, "loyalty"), { timeout: 15_000 }).toHaveLength(0);
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("1 / 10", {
    timeout: 15_000,
  });
  await guest.context().close();
});

test("a guest without a sign-in cannot open the staff pages", async ({ page, request }) => {
  await joinAsGuest(page, "Yassah Cole");
  for (const path of ["/", "/stamp", "/today"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
  // Only this app may show its pages in a frame, and only staff pages get the camera.
  const guestHeaders = (await request.get("/me")).headers();
  expect(guestHeaders["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(guestHeaders["permissions-policy"]).toContain("camera=()");
  const staffHeaders = (await request.get("/login")).headers();
  expect(staffHeaders["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(staffHeaders["permissions-policy"]).toContain("camera=(self)");
});

test("a guest chooses about messages, and takes the card off a borrowed phone (LOY-09)", async ({
  page,
}) => {
  await joinAsGuest(page, "Musu Flomo");
  await page.getByRole("link", { name: "Messages and my details" }).click();
  await page.getByRole("button", { name: "Send me messages" }).click();
  await expect(page.getByRole("button", { name: "Stop messages" })).toBeVisible();
  await page.getByRole("button", { name: "Remove the card from this phone" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove the card" }).click();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await open(page, "/me/settings");
  await expect(page).toHaveURL(/\/me$/);
});

test("a stamp added while the guest's page is still opening is shown (LOY-01)", async ({
  browser,
  baseURL,
  page,
}) => {
  const guest = await browser.newPage({ baseURL });
  const code = await joinAsGuest(guest, "Musu Fahn");
  await signInAs(page, "waiter");
  await open(page, `/stamp?code=${code}`);
  await page.getByLabel(/Bill amount/).fill("18");
  // The page is drawn without the stamp; its first question is answered after the stamp.
  let release = () => {};
  const stamped = new Promise<void>((resolve) => (release = resolve));
  await guest.route("**/api/guest/version", async (route) => {
    await stamped;
    await route.continue();
  });
  await guest.goto("/me");
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("0 / 10");
  await page.getByRole("button", { name: "Add the stamp" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1st stamp" })).toBeVisible();
  release();
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("1 / 10", {
    timeout: 10_000,
  });
  await guest.context().close();
});
