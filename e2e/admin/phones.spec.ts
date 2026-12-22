// Corex Admin for Android, block M1 (docs/admin-android-plan.md): the routes the app
// calls, Settings → Phones and notifications, phones on the Team page and the lowest
// supported app version. One phone user and one shared setting, so the tests run in order.
import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { fixture, localSupabase, open, OWNER_STATE, pushesTo, SCHEMA, signIn } from "./helpers";

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const TOKEN = "fcm:token_for_e2e-0123456789abcdef";
const LEAD_SECRET = "e2e-only-lead-notify-secret-not-for-real-0";
const APP = { "x-corex-app": "android" };
const installId = () => randomBytes(32).toString("base64url");

function registerPhone(page: Page, id: string, extra: Record<string, string> = {}) {
  return page.request.post("/api/app/device", {
    headers: APP,
    data: { installId: id, appVersion: "1.0.0", ...extra },
    maxRedirects: 0,
  });
}

test("the app's routes: public lowest version; setting up needs the app and a sign-in", async ({
  request,
}) => {
  const config = await request.get("/api/app/config");
  expect(config.status()).toBe(200);
  expect(config.headers()["cache-control"]).toContain("no-store");
  expect(await config.json()).toEqual({ ok: true, minVersion: "1.0.0" });

  const signedOut = await request.post("/api/app/device", {
    headers: APP,
    data: { installId: installId(), appVersion: "1.0.0" },
    maxRedirects: 0,
  });
  expect(signedOut.status()).toBe(401);
  expect(await signedOut.json()).toEqual({ ok: false, code: "signed-out" });
});

test("a phone is set up by the app, then renamed, given a lock time and removed in Settings", async ({
  page,
  browser,
}) => {
  const { phone } = fixture();
  await signIn(page, phone);

  const withoutHeader = await page.request.post("/api/app/device", {
    data: { installId: installId(), appVersion: "1.0.0", name: "Sneaky" },
  });
  expect(withoutHeader.status()).toBe(403);
  const unnamed = await registerPhone(page, installId());
  expect(unnamed.status()).toBe(400);
  expect(await unnamed.json()).toMatchObject({ code: "name_required" });

  const oldId = installId();
  const old = await registerPhone(page, oldId, { name: "Old Tecno" });
  expect(old.status()).toBe(200);
  expect(await old.json()).toMatchObject({
    ok: true,
    device: { name: "Old Tecno", lockAfterMinutes: 1 },
    admin: { name: phone.name },
    minVersion: "1.0.0",
    supported: true,
  });
  const newId = installId();
  const added = await registerPhone(page, newId, {
    name: "Galaxy A54",
    pushToken: TOKEN,
  });
  const device = ((await added.json()) as { device: { id: string } }).device;
  // The app starts again later: same phone, no name needed.
  const again = await registerPhone(page, newId);
  expect(((await again.json()) as { device: { id: string } }).device.id).toBe(device.id);

  await open(page, "/settings/phones");
  const current = page.getByRole("region", { name: "Galaxy A54" });
  await expect(current.getByText("This phone")).toBeVisible();
  await expect(page.getByRole("region", { name: "Old Tecno" })).toBeVisible();
  const form = current.getByRole("form", { name: "Settings for Galaxy A54" });
  await expect(form.getByLabel(/^Lock after/)).toHaveValue("1");
  await form.getByLabel(/^Phone name/).fill("Work Galaxy");
  await form.getByLabel(/^Lock after/).selectOption("5");
  await form.getByRole("button", { name: "Save phone" }).click();
  await expect(page.getByText(/Phone saved/)).toBeVisible();
  await open(page, "/settings/phones");
  const renamed = page.getByRole("region", { name: "Work Galaxy" });
  await expect(renamed.getByLabel(/^Lock after/)).toHaveValue("5");
  expect(
    ((await (await registerPhone(page, newId)).json()) as { device: { lockAfterMinutes: number } })
      .device.lockAfterMinutes,
  ).toBe(5);

  // Removing the old phone: it is told to set up again.
  await page.getByRole("button", { name: "Remove Old Tecno" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove phone" }).click();
  // The dialog hides the page while open; the phone is gone once it closes.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Old Tecno" })).toHaveCount(0);
  const gone = await registerPhone(page, oldId);
  expect(gone.status()).toBe(410);
  expect(await gone.json()).toMatchObject({ code: "removed" });

  // Notification choices start from the approved defaults and are kept.
  const prefs = page.getByRole("form", { name: "Notification choices" });
  await expect(prefs.getByLabel("New website leads")).toBeChecked();
  await expect(prefs.getByLabel("Daily summary at 07:00")).not.toBeChecked();
  await prefs.getByLabel("Daily summary at 07:00").check();
  await prefs.getByLabel("Payments recorded by others").uncheck();
  await prefs.getByRole("button", { name: "Save notification choices" }).click();
  await expect(page.getByText("Notification choices saved.")).toBeVisible();
  await open(page, "/settings/phones");
  await expect(prefs.getByLabel("Daily summary at 07:00")).toBeChecked();
  await expect(prefs.getByLabel("Payments recorded by others")).not.toBeChecked();

  // Notifications: this phone has a token, so a test reaches it.
  await expect(page.getByText("Notifications on")).toBeVisible();
  // Other tests record payments meanwhile, which also reach this phone.
  const tests = async () =>
    (await pushesTo(TOKEN)).filter((p) => p.android.notification.channel_id === "general");
  await page.getByRole("button", { name: "Send a test notification" }).click();
  await expect(page.getByText("Sent to your phone.")).toBeVisible();
  expect(await tests()).toHaveLength(1);
  expect((await tests())[0]).toMatchObject({
    notification: { title: "Notifications work" },
    data: { path: "/settings/phones" },
    android: { notification: { visibility: "PRIVATE", channel_id: "general" } },
  });
  // Android refuses notifications: the app says so, and nothing more is sent to it.
  const refused = await page.request.post("/api/app/device", {
    headers: APP,
    data: { installId: newId, appVersion: "1.0.0", notifications: false },
  });
  expect(refused.status()).toBe(200);
  await open(page, "/settings/phones");
  await expect(page.getByText(/^Notifications off/)).toBeVisible();
  await page.getByRole("button", { name: "Send a test notification" }).click();
  await expect(page.getByText(/None of your phones can receive notifications yet/)).toBeVisible();
  expect(await tests()).toHaveLength(1);
  // Allowed again.
  await registerPhone(page, newId, { pushToken: TOKEN });

  await open(page, "/activity?area=team");
  await expect(page.getByText('Removed the phone "Old Tecno"; it is signed out')).toBeVisible();

  // A new website lead: once, without the client's details, and only with the secret.
  const { url, serviceKey } = localSupabase();
  const LEAD = randomUUID();
  const saved = await page.request.post(`${url}/rest/v1/leads`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Profile": SCHEMA,
      Prefer: "return=minimal",
    },
    data: {
      id: LEAD,
      name: "Secret Client",
      organization: "Hidden Traders",
      country: "Liberia",
      product: "finance",
      phone: "+231 77 000 0999",
      message: "Please call me about the finance system.",
      consent: true,
    },
  });
  expect(saved.status()).toBe(201);
  const notify = (leadId: string, secret = LEAD_SECRET) =>
    page.request.post("/api/notify/lead", {
      headers: { Authorization: `Bearer ${secret}` },
      data: { leadId },
    });
  expect([401, 429]).toContain((await notify(LEAD, "x".repeat(42))).status());
  expect(await (await notify(LEAD)).json()).toMatchObject({ ok: true, push: "sent" });
  expect(await (await notify(LEAD)).json()).toMatchObject({ ok: true, push: "repeat" });
  expect((await notify(randomUUID())).status()).toBe(500);
  const lead = (await pushesTo(TOKEN)).filter((p) => p.data.path === `/leads/${LEAD}`);
  expect(lead).toHaveLength(1);
  expect(JSON.stringify(lead)).not.toMatch(/Secret Client|Hidden Traders|000 0999/);

  // A teammate removes every phone of this admin: the phone's session ends at once.
  const owner = await browser.newContext({ storageState: OWNER_STATE });
  const ownerPage = await owner.newPage();
  await open(ownerPage, "/settings/team");
  const row = ownerPage.getByRole("row").filter({ hasText: phone.name });
  await expect(row.getByRole("cell").nth(4)).toHaveText("1");
  await row.getByRole("button", { name: `Remove phones of ${phone.name}` }).click();
  await ownerPage.getByRole("dialog").getByRole("button", { name: "Remove phones" }).click();
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);
  await expect(row.getByRole("cell").nth(4)).toHaveText("0");
  await owner.close();

  await page.goto("/settings/phones");
  await expect(page).toHaveURL(/\/login\/verify/);
  expect((await registerPhone(page, newId)).status()).toBe(401);
});

test.describe("as the owner", () => {
  test.use({ storageState: OWNER_STATE });

  test("the lowest app version is set in Security and reaches the app", async ({ page }) => {
    await open(page, "/settings/security");
    const form = page.getByRole("form", { name: "Android app" });
    await form.getByLabel(/^Lowest app version allowed/).fill("1.2");
    await form.getByRole("button", { name: "Save app version" }).click();
    await expect(form.getByText("Enter a version such as 1.0.0")).toBeVisible();
    await form.getByLabel(/^Lowest app version allowed/).fill("1.2.0");
    await form.getByRole("button", { name: "Save app version" }).click();
    await expect(page.getByText(/older than 1.2.0 are now asked to update/)).toBeVisible();
    try {
      const config = await page.request.get("/api/app/config");
      expect(await config.json()).toEqual({ ok: true, minVersion: "1.2.0" });
    } finally {
      await form.getByLabel(/^Lowest app version allowed/).fill("1.0.0");
      await form.getByRole("button", { name: "Save app version" }).click();
      await expect(page.getByText(/older than 1.0.0 are now asked to update/)).toBeVisible();
    }
  });

  test("Phones and notifications passes at every width", async ({ page }) => {
    for (const width of widths) {
      await setWidth(page, width);
      await open(page, "/settings/phones");
      await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
      await expect(page.getByRole("region", { name: "No phones yet" })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
    }
  });
});
