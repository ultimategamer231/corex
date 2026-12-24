// The front desk (docs/clinic-plan.md, H2): send to a doctor who answers (CLN-14),
// emergencies (CLN-15), referrals, and patient cards that a camera
// reads (CLN-13).
import { writeFileSync } from "node:fs";
import { chromium, expect, type Page, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "../helpers";
import { confirm, open, signInAs } from "./helpers";

test.describe.configure({ mode: "serial" });

const suffix = Date.now().toString(36);
const last = `Desk${suffix}`;
const patient = `Musu ${last}`;
let number = "";
let patientUrl = "";

const row = (page: Page) => page.getByRole("row", { name: new RegExp(patient) });

async function sendTo(page: Page, doctor: RegExp) {
  const panel = page.getByRole("region", { name: `Send ${patient} to a doctor` });
  await panel.getByRole("radio", { name: doctor }).check();
  await panel.getByRole("button", { name: /^Send to / }).click();
}

test("the Receptionist adds a walk-in and sends the patient to a doctor", async ({ page }) => {
  await signInAs(page, "receptionist");
  await open(page, "/patients/new");
  const form = page.getByRole("form", { name: "Register patient" });
  await form.getByRole("textbox", { name: "First name" }).fill("Musu");
  await form.getByRole("textbox", { name: "Last name" }).fill(last);
  await form.getByRole("combobox", { name: "Sex" }).selectOption("female");
  await form.getByRole("combobox", { name: "Allergies" }).selectOption("no");
  await form.getByRole("button", { name: "Register patient" }).click();
  await expect(page.getByText(/Patient registered as PT-/)).toBeVisible();
  patientUrl = new URL(page.url()).pathname;
  number = /PT-\d{4}-\d{5}/.exec((await page.locator("main").textContent()) ?? "")?.[0] ?? "";
  await page.getByRole("link", { name: "Add to queue" }).click();
  await page.getByRole("button", { name: `Add ${patient} to the queue` }).click();
  await expect(page.getByRole("heading", { name: `Send ${patient} to a doctor` })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expectNoSeriousA11yViolations(page);
  await sendTo(page, /Samuel Dolo/);
  await expect(row(page)).toContainText("Waiting for an answer");
});

test("the Doctor says no, and the front desk sees why", async ({ page }) => {
  await signInAs(page, "clinician");
  await open(page, "/my-patients");
  const mine = page
    .getByRole("region", { name: "Sent to you" })
    .getByRole("listitem")
    .filter({ hasText: patient });
  await mine.getByRole("button", { name: "I cannot" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("A few words for the front desk").fill("In surgery until 3");
  await dialog.getByRole("button", { name: "Give back" }).click();
  await expect(mine).toHaveCount(0);

  await page.context().clearCookies();
  await signInAs(page, "receptionist");
  await open(page, "/queue");
  await expect(row(page)).toContainText("Dr. Dolo cannot: In surgery until 3");
  await row(page).getByRole("link", { name: "Send" }).click();
  await page.waitForLoadState("networkidle");
  await sendTo(page, /Samuel Dolo/);
  await expect(row(page)).toContainText("Waiting for an answer");
  // The Receptionist marks an emergency.
  await row(page).getByRole("link", { name: patient }).click();
  await page.waitForLoadState("networkidle");
  await confirm(page, "Mark as an emergency", "Mark as an emergency");
  await expect(page.getByText("Emergency", { exact: true })).toBeVisible();
});

test("the Doctor accepts, opens the visit and writes a referral letter", async ({ page }) => {
  await signInAs(page, "clinician");
  await open(page, "/my-patients");
  await page
    .getByRole("form", { name: `Accept ${patient}` })
    .getByRole("button")
    .click();
  await page
    .getByRole("form", { name: `Start visit for ${patient}` })
    .getByRole("button")
    .click();
  await expect(page.getByRole("heading", { level: 1, name: `Visit: ${patient}` })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByText("Refer this patient").click();
  const form = page.getByRole("form", { name: "Refer this patient" });
  await form.getByRole("textbox", { name: "Letter" }).fill("Please look at the hernia.");
  await form.getByRole("button", { name: "Refer" }).click();
  await expect(
    form.getByText("Choose a doctor here, or write the department or hospital"),
  ).toBeVisible();
  await form
    .getByRole("textbox", { name: "Or another department or hospital" })
    .fill("County hospital, surgery");
  await form.getByRole("button", { name: "Refer" }).click();
  const letter = page.getByRole("link", { name: /Print the letter/ });
  await expect(letter).toBeVisible();
  const href = (await letter.getAttribute("href")) ?? "";
  const pdf = await page.request.get(href);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await expectNoSeriousA11yViolations(page);

  // The letter is for doctors only (CLN-01).
  await page.context().clearCookies();
  await signInAs(page, "nurse");
  expect((await page.request.get(href)).status()).toBe(404);
});

test("a camera reads the patient card and finds the patient", async ({
  browser,
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  await signInAs(page, "receptionist");
  const card = await page.request.get(`${patientUrl}/card`);
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("application/pdf");

  const { qrPath } = await import("../../packages/product/src/qr");
  const { size, path } = qrPath(number);
  const scene = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await scene.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#6b4f3a">
     <div style="background:#fff;padding:30px;transform:rotate(6deg)">
     <svg viewBox="0 0 ${size} ${size}" width="420" height="420"><path d="${path}"/></svg></div>`,
  );
  const frame = await scene.screenshot({ type: "jpeg", quality: 85 });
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
    const desk = await camera.newPage({ baseURL });
    await signInAs(desk, "receptionist");
    await open(desk, "/queue");
    await desk.getByRole("button", { name: "Scan a patient card" }).click();
    await expect(desk.getByRole("form", { name: "Add to the queue" })).toContainText(patient, {
      timeout: 20_000,
    });
  } finally {
    await camera.close();
  }
});
