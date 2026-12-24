// Student photos: added by the Registrar, cut to passport size, seen only by the office,
// printed on the ID card and never kept on the device (SPEC.md 7.5 and 10.2).
import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
} from "../helpers";
import { open, signInAs } from "../school/helpers";

test("the Registrar adds, replaces and removes a photo", async ({ page, browser }) => {
  await signInAs(page, "registrar");
  await open(page, "/students?q=Sando+Kamara");
  await page.getByRole("link", { name: "Sando Kamara" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Sando Kamara" })).toBeVisible();
  const profile = new URL(page.url()).pathname;
  await open(page, `${profile}?tab=details`);
  const form = page.getByRole("form", { name: "Photo of Sando Kamara" });
  const chooser = form.getByLabel("New photo");
  const save = form.getByRole("button", { name: "Save photo" });

  // Not a picture: refused in the browser, nothing is sent.
  await chooser.setInputFiles({
    name: "face.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("<svg onload=alert(1)>"),
  });
  await expect(form.getByRole("status")).toContainText("could not be opened as a photo");

  await chooser.setInputFiles({
    name: "face.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  });
  await expect(form.getByRole("img", { name: "Sando Kamara, as it will look" })).toBeVisible();
  for (const width of [360, 1440]) {
    await setWidth(page, width);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  }
  await save.click();
  await expect(form.getByText("Photo saved.")).toBeVisible();
  const shown = page.getByRole("img", { name: "Sando Kamara", exact: true });
  await expect(shown).toBeVisible();
  const size = () =>
    shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  await expect.poll(size).toEqual([480, 600]);
  const first = await shown.getAttribute("src");
  await saveScreenshot(page, test.info(), "student-photo");

  // Private: never stored by the browser, closed to teachers, families and visitors.
  const answer = await page.request.get(`${profile}/photo`);
  expect(answer.headers()).toMatchObject({
    "content-type": "image/jpeg",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  expect(answer.headers()["content-disposition"]).toBeTruthy();
  for (const role of ["teacher", "parent"] as const) {
    const context = await browser.newContext();
    const other = await context.newPage();
    await signInAs(other, role);
    const refused = await other.request.get(`${profile}/photo`);
    expect(refused.headers()["content-type"] ?? "", role).not.toContain("image");
    expect(refused.status(), role).toBeGreaterThanOrEqual(400);
    await context.close();
  }
  const visitor = await browser.newContext();
  const closed = await visitor.request.get(new URL(`${profile}/photo`, page.url()).href);
  expect(closed.headers()["content-type"] ?? "").not.toContain("image");
  await visitor.close();

  const card = await page.request.get(`/reports/id-cards?student=${profile.split("/").at(-1)}`);
  expect(card.headers()["content-type"]).toBe("application/pdf");
  expect((await card.body()).toString("latin1")).toContain("/DCTDecode");

  await chooser.setInputFiles({
    name: "newer.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  });
  await save.click();
  await expect.poll(() => shown.getAttribute("src")).not.toBe(first);
  await expect.poll(size).toEqual([480, 600]);

  await page.getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove photo" }).click();
  await expect(shown).toHaveCount(0);
  expect((await page.request.get(`${profile}/photo`)).status()).toBe(404);
});
