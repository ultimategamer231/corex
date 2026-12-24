// The Bible, certificates and reports in the browser (docs/church-plan.md, C7).
import { expect, type Page, test } from "@playwright/test";
import { open, signInAs, unique } from "./helpers";

const letters = () => unique().replace(/\d/g, (d) => "abcdefghij".charAt(Number(d)));

async function download(page: Page, path: string) {
  const file = await page.request.get(path);
  return { status: file.status(), type: file.headers()["content-type"] ?? "", file };
}

test("the Bible opens a verse, finds words and shows them on a big screen", async ({ page }) => {
  await signInAs(page, "usher");
  await open(page, "/bible?at=John 3:16");
  await expect(page.getByRole("heading", { level: 2, name: "John 3" })).toBeVisible();
  const verse = page.getByRole("button", { name: /For God so loved the world/ });
  await expect(verse).toHaveAttribute("aria-pressed", "true");
  // Tools for the office are not for everybody.
  await expect(page.getByRole("button", { name: "Send to members" })).toHaveCount(0);

  await page.getByLabel("Search words or a verse").fill("joyful noise");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /Psalm 100:1/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Psalm 100" })).toBeVisible();
  await expect(page).toHaveURL(/at=Psalm%20100%3A1/);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 2, name: "John 3" })).toBeVisible();
  await page.goForward();

  await page.getByRole("button", { name: "Show on a big screen" }).click();
  const screen = page.getByRole("dialog");
  await expect(screen.getByRole("heading")).toHaveText("Psalm 100:1");
  await page.keyboard.press("ArrowRight");
  await expect(screen.getByRole("heading")).toHaveText("Psalm 100:2");
  await expect(screen).toContainText("Serve the LORD with gladness");
  await page.keyboard.press("Escape");
  await expect(screen).toBeHidden();
});

test("the Bible works without internet, also after signing out (CHU-22)", async ({ page }) => {
  test.setTimeout(90_000);
  await signInAs(page, "dept-head");
  await open(page, "/bible?at=Psalm 23");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
      );
  });
  await page.reload();
  // Nobody downloads 66 books without asking: only the one that was opened is here.
  const books = () =>
    page.evaluate(async () => {
      const all = await Promise.all(
        (await caches.keys()).map(async (k) =>
          (await (await caches.open(k)).keys()).map((r) => r.url),
        ),
      );
      return all.flat().filter((url) => url.includes("/kjv/")).length;
    });
  expect(await books()).toBe(1);
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByText("Works offline")).toBeVisible({ timeout: 30_000 });
  expect(await books()).toBe(66);
  await page.context().setOffline(true);
  await page.goto("/bible?at=Jude 3");
  await expect(
    page.getByRole("button", { name: /Beloved, when I gave all diligence/ }),
  ).toBeVisible();
  await page.getByLabel("Search words or a verse").fill("jesus wept");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /John 11:35/ })).toBeVisible();
  await page.context().setOffline(false);
  await page.goto("/bible");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /menu for/i }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  // The words stay on the device; the page of the person who left does not.
  const kept = await page.evaluate(async () => {
    const bible = (await caches.keys()).filter((k) => k.startsWith("corex-keep-"));
    const pages = await caches.match("/bible", { ignoreSearch: true });
    return { bible: bible.length, pages: pages !== undefined };
  });
  expect(kept).toEqual({ bible: 1, pages: false });
});

test("the secretary puts a passage into an event and into a message", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAs(page, "secretary");
  await open(page, "/bible?at=Isaiah 9:6");
  await page.getByRole("button", { name: "Add to an event" }).click();
  const dialog = page.getByRole("dialog");
  const event = dialog.getByLabel(/^Event/);
  const choir = event.locator("option", { hasText: "Choir practice" });
  await event.selectOption(await choir.getAttribute("value"));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Isaiah 9:6.*Choir practice/ })).toBeVisible();
  await page.getByRole("button", { name: "Send to members" }).click();
  await expect(dialog.getByRole("textbox", { name: /message/i })).toHaveValue(
    /For unto us a child is born.*\nIsaiah 9:6 \(KJV\)/,
  );
});

test("a certificate is written, signed, printed and checked by its code (CHU-18)", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const child = `Baby ${letters()}`;
  await signInAs(page, "secretary");
  await open(page, "/certificates/new?kind=dedication");
  await page.getByLabel(/^Name of the child/).fill(child);
  await page.getByLabel("Parents").fill("Moses and Comfort Dennis");
  await page.getByLabel("Place").fill("Main hall");
  await page.getByLabel(/^Dedicated by/).fill("Pastor Emmanuel Sumo");
  const paper = page.getByRole("region", { name: "The certificate" });
  await expect(paper).toContainText(child);
  await expect(paper).toContainText("child of Moses and Comfort Dennis, was dedicated to the Lord");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/certificates\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Waiting for the pastor to sign")).toBeVisible();
  await expect(page.getByText(/DED-\d{4}-\d{4}/).first()).toBeVisible();
  // Nothing to print, and nobody but a pastor signs.
  await expect(page.getByRole("button", { name: "Sign it" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Print or save PDF" })).toHaveCount(0);
  const url = new URL(page.url()).pathname;
  expect((await download(page, `${url}/pdf`)).status).toBe(404);

  const pastor = await (await browser.newContext()).newPage();
  await signInAs(pastor, "pastor");
  await expect(pastor.getByText(/for your signature/).first()).toBeVisible();
  await open(pastor, url);
  // The office changes a word meanwhile: the pastor has to read it again.
  await page.getByLabel("Place").fill("Main hall, Sinkor");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await pastor.getByRole("button", { name: "Sign it" }).click();
  const dialog = pastor.getByRole("dialog");
  await dialog.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(dialog).toContainText("Read it again before you sign");
  await open(pastor, url);
  await pastor.getByRole("button", { name: "Sign it" }).click();
  await dialog.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(pastor.getByText("Signed", { exact: true }).first()).toBeVisible();
  const pdf = await download(pastor, `${url}/pdf`);
  expect(pdf.type).toBe("application/pdf");

  // Whoever holds the paper, without an account.
  const check = await pastor
    .getByRole("link", { name: "What the QR code shows" })
    .getAttribute("href");
  const code = check?.split("/").at(-1) ?? "";
  const guest = await (await browser.newContext()).newPage();
  await open(guest, `/certificate/${code}`);
  await expect(guest.getByRole("heading", { name: "This certificate is real" })).toBeVisible();
  await expect(guest.getByRole("main")).toContainText(child);
  expect((await download(guest, `/certificate/${code}/pdf`)).type).toBe("application/pdf");

  await pastor.getByRole("button", { name: "Cancel this certificate" }).click();
  await dialog.getByLabel(/^Why/).fill("The name was wrong");
  await dialog.getByRole("button", { name: "Cancel the certificate" }).click();
  await expect(pastor.getByText("The name was wrong")).toBeVisible();
  await open(guest, `/certificate/${code}`);
  await expect(guest.getByRole("heading", { name: "This certificate is not valid" })).toBeVisible();
  await expect(guest.getByRole("main")).not.toContainText(child);
  expect((await download(guest, `/certificate/${code}/pdf`)).status).toBe(404);
  await open(guest, "/certificate/6b1f7a52-1111-4222-8333-944445555666");
  await expect(guest.getByRole("heading", { name: "No certificate found" })).toBeVisible();
});

test("the treasurer opens and downloads giving statements (CHU-11)", async ({ page }) => {
  await signInAs(page, "treasurer");
  await open(page, "/reports");
  await expect(page.getByRole("navigation", { name: "Reports" }).getByRole("link")).toHaveCount(3);
  await page.getByRole("link", { name: /Grace/ }).first().click();
  await expect(page.getByRole("heading", { name: "Giving statement", exact: true })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Total given" })).toBeVisible();
  const one = await page.getByRole("link", { name: "Download this one" }).getAttribute("href");
  expect((await download(page, one ?? "")).type).toBe("application/pdf");
  await open(page, "/reports");
  const all = await page.getByRole("link", { name: "All members, one PDF" }).getAttribute("href");
  expect((await download(page, all ?? "")).type).toBe("application/pdf");
  const excel = await page.getByRole("link", { name: "Download Excel" }).getAttribute("href");
  expect((await download(page, excel ?? "")).type).toContain("spreadsheet");
  for (const report of ["giving", "money"])
    for (const format of ["pdf", "xlsx"])
      expect(
        (await download(page, `/reports/export?report=${report}&format=${format}`)).status,
      ).toBe(200);
});

test("reports about people and about money stay with their own roles (CHU-14)", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, "secretary");
  await open(page, "/reports?report=statements");
  // The secretary gets the first report of their own instead.
  await expect(page.getByRole("main")).not.toContainText("Giving");
  await expect(page.getByRole("heading", { name: "Attendance by service" })).toBeVisible();
  for (const report of ["statements", "giving", "money"])
    expect((await download(page, `/reports/export?report=${report}&format=pdf`)).status).toBe(404);
  for (const report of ["attendance", "membership", "souls"])
    expect((await download(page, `/reports/export?report=${report}&format=xlsx`)).status).toBe(200);
  const statement = await page.request.get("/reports/statements/pdf", { maxRedirects: 0 });
  expect(statement.status()).toBe(307);

  await page.context().clearCookies();
  await signInAs(page, "usher");
  for (const path of ["/reports", "/certificates"]) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  }
});
