// The whole loop as it happens at a table: a guest joins from the table's QR code, the
// waiter's camera reads the code on the guest's phone, and the stamp appears on that phone
// by itself. The camera is a video of the guest's real screen, held slightly crooked.
import { writeFileSync } from "node:fs";
import { chromium, devices, expect, test } from "@playwright/test";
import { find, joinAsGuest, newPhone, open, signInAs } from "./helpers";

const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

test("the waiter scans the guest's phone and the stamp appears on it (LOY-01)", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const guestContext = await browser.newContext({ ...phone, baseURL });
  const guest = await guestContext.newPage();
  const code = await joinAsGuest(guest, "Sarah Yarkpa");
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Welcome, Sarah");
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("0 / 10");
  await guest.waitForLoadState("networkidle");

  // What the waiter's camera sees: the phone on a table, tilted.
  const screen = (await guest.screenshot()).toString("base64");
  const scene = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await scene.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#6b4f3a;overflow:hidden">
     <img src="data:image/png;base64,${screen}" style="height:860px;border:14px solid #111;border-radius:40px;transform:perspective(1400px) rotateX(14deg) rotate(7deg)">`,
  );
  const frame = await scene.screenshot({ type: "jpeg", quality: 80 });
  const video = testInfo.outputPath("camera.mjpeg");
  writeFileSync(video, Buffer.concat([frame, frame, frame, frame]));

  const camera = await chromium.launch({
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${video}`,
    ],
  });
  try {
    const waiter = await camera.newPage({ ...phone, baseURL });
    await signInAs(waiter, "waiter");
    await open(waiter, "/stamp");
    await waiter.getByRole("button", { name: "Scan the guest's code" }).click();
    await expect(waiter.getByRole("region", { name: "Guest" })).toContainText("Sarah Yarkpa", {
      timeout: 20_000,
    });
    await expect(waiter.getByLabel("Guest's code or phone number")).toHaveValue(code);
    await expect(waiter.getByRole("dialog")).toBeHidden();
    await waiter.getByLabel(/Bill amount/).fill("18");
    await waiter.getByRole("button", { name: "Add the stamp" }).click();
    await expect(
      waiter.getByRole("status").filter({ hasText: "Sarah has the 1st stamp." }),
    ).toBeVisible();
  } finally {
    await camera.close();
  }
  // Nobody touches the guest's phone.
  await expect(guest.getByRole("region", { name: "Stamp card" })).toContainText("1 / 10", {
    timeout: 15_000,
  });
  await guestContext.close();
});

test("the code also opens from the phone's own camera, after signing in", async ({
  browser,
  baseURL,
  page,
}) => {
  const guest = await browser.newPage({ baseURL });
  const code = await joinAsGuest(guest, "Oretha Wesseh");
  await guest.context().close();
  // The QR code holds this address.
  await page.goto(`/stamp?code=${code}`);
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Email").fill("waiter@e2e-loyalty.corex.test");
  await page.getByLabel("Password").fill("Test@2026pass");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("region", { name: "Guest" })).toContainText("Oretha Wesseh");
});

test("a known number never opens a card, and staff move it to another phone once (LOY-08)", async ({
  browser,
  baseURL,
  page,
}) => {
  const number = newPhone();
  const first = await (await browser.newContext({ ...phone, baseURL })).newPage();
  await open(first, "/t/table02");
  await expect(first.getByText("Table 2")).toBeVisible();
  await first.getByLabel("Your name").fill("Tenneh Sirleaf");
  await first.getByLabel("Phone number").fill(number);
  await first.getByRole("button", { name: "Get my stamp card" }).click();
  await expect(first).toHaveURL(/\/me/);

  const second = await (await browser.newContext({ ...phone, baseURL })).newPage();
  await open(second, "/t/table02");
  await second.getByLabel("Your name").fill("Someone Else");
  await second.getByLabel("Phone number").fill(number);
  await second.getByRole("button", { name: "Get my stamp card" }).click();
  await expect(second.getByRole("alert").first()).toContainText("already has a card here");
  await expect(second.getByText("Tenneh")).toHaveCount(0);

  await signInAs(page, "waiter");
  await open(page, "/stamp");
  await find(page, number);
  const [answer] = await Promise.all([
    // Read at once: the browser forgets an answer when the page moves on.
    page
      .waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/stamp"))
      .then((r) => r.text()),
    page.getByRole("button", { name: "Open the card on another phone" }).click(),
  ]);
  await expect(page.getByRole("img", { name: "Code that opens the card" })).toBeVisible();
  const link = /\/link\/[\w-]+/.exec(answer)?.[0] ?? "";
  await open(second, link);
  await second.getByRole("button", { name: "Open my card on this phone" }).click();
  await expect(second).toHaveURL(/\/me/);
  await expect(second.getByRole("heading", { level: 1 })).toContainText("Tenneh");
  // The first phone is signed out of the card, and the link is used up.
  await open(first, "/me");
  await expect(first.getByLabel("Your name")).toBeVisible();
  await open(first, link);
  await first.getByRole("button", { name: "Open my card on this phone" }).click();
  await expect(first.getByRole("alert").first()).toContainText("already used");
});
