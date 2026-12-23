// Checking in at the door: with the camera, by name, without internet, guests, and what the
// office sees afterwards.
import { writeFileSync } from "node:fs";
import { chromium, devices, expect, type Page, test } from "@playwright/test";
import { outboxItems } from "../helpers";
import { open, openDoor, signInAs, unique } from "./helpers";

const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

/** Adds a member for one test, so tests running at the same time do not meet. */
async function addMember(page: Page): Promise<string> {
  const letters = unique().replace(/\d/g, (d) => "abcdefghij".charAt(Number(d)));
  await open(page, "/members/new");
  await page.getByLabel("First name").fill("Door");
  await page.getByLabel("Last name").fill(letters);
  await page.getByRole("button", { name: "Add the member" }).click();
  await expect(page).toHaveURL(/\/members\/[0-9a-f-]{36}/);
  return (await page.getByRole("heading", { level: 1 }).textContent()) ?? "";
}

/** The service worker controls the page and has all three door pages. */
async function readyForOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
      );
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
}

test("the usher scans a printed card once, however long it is held (CHU-01)", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const office = await browser.newPage({ baseURL, deviceScaleFactor: 3 });
  await signInAs(office, "secretary");
  const name = await addMember(office);
  const card = await office.getByRole("img", { name: `QR code of ${name}` }).screenshot();
  const scene = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await scene.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#6b4f3a">
     <div style="background:#fff;padding:40px;transform:rotate(6deg)">
     <img src="data:image/png;base64,${card.toString("base64")}" style="width:360px"></div>`,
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
    const usher = await camera.newPage({ ...phone, baseURL });
    await signInAs(usher, "usher");
    await openDoor(usher);
    const scan = usher.getByRole("button", { name: "Scan the cards" });
    if (await scan.isVisible()) await scan.click();
    await expect(usher.getByText(`${name} is in`)).toBeVisible({ timeout: 20_000 });
    // The card stays in front of the camera: nothing changes.
    await usher.waitForTimeout(5_000);
    await expect(usher.getByText(`${name} is in`)).toBeVisible();
    await expect.poll(() => outboxItems(usher, "church")).toHaveLength(0);
    await usher.getByRole("link", { name: "Today" }).click();
    await expect(usher.getByRole("listitem").filter({ hasText: name })).toHaveCount(1);
  } finally {
    await camera.close();
  }
  await office.close();
  await scene.close();
});

test("a check-in without internet arrives once and can be undone (CHU-02)", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const office = await browser.newPage({ baseURL });
  await signInAs(office, "secretary");
  const name = await addMember(office);

  await signInAs(page, "usher");
  await openDoor(page);
  await readyForOffline(page);
  await openDoor(page);
  await context.setOffline(true);
  await page.getByLabel("No card? Find by name").fill(name);
  await page.getByRole("button", { name: `Check in ${name}` }).click();
  await expect(page.getByText(`${name} is in`)).toBeVisible();
  expect(await outboxItems(page, "church")).toHaveLength(1);
  // The other pages open too, and know who is in.
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page.getByRole("region", { name: "Not sent yet" })).toContainText(name);
  await expect(page.getByRole("button", { name: `Undo for ${name}` })).toBeVisible();
  await page.getByRole("link", { name: "Guests" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome a guest");
  await expect(page.getByText("Guests count in the attendance of Prayer day.")).toBeVisible();

  await context.setOffline(false);
  await expect.poll(() => outboxItems(page, "church"), { timeout: 15_000 }).toHaveLength(0);
  await openDoor(page, "/door/today");
  await expect(page.getByRole("button", { name: `Undo for ${name}` })).toHaveCount(1);
  await page.getByRole("button", { name: `Undo for ${name}` }).click();
  await expect(page.getByRole("button", { name: `Undo for ${name}` })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await openDoor(page, "/door/today");
  await expect(page.getByText(name)).toHaveCount(0);
  await office.close();
});

test("a guest is written down, and only the office sees the phone number", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = `Guest ${unique()}`;
  await signInAs(page, "usher");
  await openDoor(page, "/door/guests");
  const form = page.getByRole("form", { name: "Welcome a guest" });
  await form.getByRole("button", { name: "Save the guest" }).click();
  await expect(form.getByText("Enter the name")).toBeVisible();
  await form.getByLabel("Name", { exact: false }).first().fill(guest);
  await form.getByLabel("Phone number").fill("0770 555 123");
  await form.getByLabel("Invited by (if anyone)").fill("gra");
  await page.getByRole("button", { name: "Grace Toe" }).click();
  await form.getByLabel("A call or visit from the church").check();
  await form.getByRole("button", { name: "Save the guest" }).click();
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: guest }),
  ).toBeVisible();
  await expect.poll(() => outboxItems(page, "church")).toHaveLength(0);
  // Nothing sent to an usher's phone has a member's or a guest's number.
  for (const path of ["/door", "/door/guests", "/door/today"]) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain("Grace Toe");
    expect(html).not.toContain("+23177");
  }
  // The rest of the office is closed to an usher.
  await page.goto("/attendance");
  await expect(page.getByRole("heading", { name: "Attendance", level: 1 })).toHaveCount(0);

  const office = await browser.newPage({ baseURL });
  await signInAs(office, "secretary");
  await open(office, "/attendance");
  await office.getByRole("link", { name: "Prayer day" }).first().click();
  const row = office.getByRole("listitem").filter({ hasText: guest });
  await expect(row).toContainText("Invited by Grace Toe");
  await expect(row).toContainText("Call or visit");
  await expect(row.getByRole("link", { name: "+231" })).toHaveAttribute(
    "href",
    "tel:+231770555123",
  );
  await office.close();
});

test("a card read with the phone's own camera opens that member", async ({ page }) => {
  await signInAs(page, "secretary");
  const name = await addMember(page);
  await page.goto("/door");
  const html = await (await page.request.get("/door")).text();
  const at = html.indexOf(name);
  const code = /[A-HJ-NP-Z2-9]{12}/.exec(html.slice(Math.max(0, at - 60), at))?.[0] ?? "";
  await open(page, `/c/${code}`);
  await page.getByRole("link", { name: "I am an usher" }).click();
  const found = page.getByRole("region", { name: "Card" });
  await expect(found).toContainText(name);
  await found.getByRole("button", { name: "Check in" }).click();
  await expect(page.getByText(`${name} is in`)).toBeVisible();
});

test("the office finds who was not seen in six weeks (CHU-03)", async ({ page }) => {
  await signInAs(page, "admin");
  const needs = page.getByRole("region", { name: "Needs you" });
  await expect(needs).toContainText("1 member not seen in six weeks");
  await needs.getByRole("link", { name: /See names/ }).click();
  await expect(page).toHaveURL(/show=away/);
  await expect(page.getByRole("link", { name: "Fatu Kamara" }).first()).toBeVisible();
  // Joseph is abroad with an excuse; James missed one Sunday.
  await expect(page.getByText("Joseph Flomo")).toHaveCount(0);
  await expect(page.getByText("James Pewee")).toHaveCount(0);
  await page.getByRole("link", { name: "Fatu Kamara" }).first().click();
  await expect(page.getByText("Missed 7 weeks in a row since.")).toBeVisible();
});

test("the office adds a service of the past and takes it off again", async ({ page }) => {
  await signInAs(page, "secretary");
  await open(page, "/attendance");
  const name = `Revival ${unique()}`;
  await page.getByRole("button", { name: "Add a service" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Name/).fill(name);
  // Not today: the other tests are at the door.
  await dialog.getByLabel(/Day/).fill(new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.getByRole("button", { name: "It was not held" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take it off" }).click();
  await expect(page).toHaveURL(/\/attendance$/);
  await expect(page.getByText(name)).toHaveCount(0);
});

test("a department head takes attendance of their own department (CHU-05)", async ({ page }) => {
  await signInAs(page, "dept-head");
  await open(page, "/departments");
  await expect(page.getByText("Missing three times")).toBeVisible();
  await page.getByRole("button", { name: "Take attendance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Mercy Tokpa").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("1 there").first()).toBeVisible();
});

test("check-ins outlast the session of the usher who made them", async ({ page, context }) => {
  test.setTimeout(60_000);
  await signInAs(page, "usher");
  await openDoor(page);
  await context.setOffline(true);
  await page.getByLabel("No card? Find by name").fill("james pew");
  await page.getByRole("button", { name: "Check in James Pewee" }).click();
  await expect(page.getByText("James Pewee is in")).toBeVisible();
  // The session ends before the phone has internet again.
  await context.clearCookies();
  await page.goto("about:blank");
  await context.setOffline(false);
  await page.goto("/login?reason=signed-out");
  await expect(page.getByText("1 record on this device is not sent yet.")).toBeVisible();
  // Somebody else on the same phone neither sees nor sends it.
  await signInAs(page, "secretary");
  await expect(page.getByText(/waiting/)).toHaveCount(0);
  await context.clearCookies();
  await signInAs(page, "usher");
  await openDoor(page, "/door/today");
  await expect(page.getByRole("button", { name: "Undo for James Pewee" })).toBeVisible();
  await page.getByRole("button", { name: "Undo for James Pewee" }).click();
});
