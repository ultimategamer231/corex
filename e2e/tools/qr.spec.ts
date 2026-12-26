import { expect, type Page, test } from "@playwright/test";
import { crc32 } from "node:zlib";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { keptForOffline, leaks, notAllowed, warmed, watchedBrowser } from "./network";
import { download, next, readCode, smallPhone, views } from "./qr";

const kind = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
/** Phones and wide screens each have their own place for the result of the scan. */
const said = (page: Page, words: string) => page.getByText(words).filter({ visible: true });
const openStyle = (page: Page) => page.getByRole("button", { name: /^Color and logo/ }).click();

/** A logo that tries to run a script and to load something from elsewhere (TOOL-09). */
const badLogo = {
  name: 'logo"><script>window.hacked=1</script>.svg',
  mimeType: "image/svg+xml",
  buffer: Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" onload="window.hacked=1"><circle cx="20" cy="20" r="20" fill="#14532D"/><script>window.hacked=1;fetch("/hacked")</script><image href="https://example.com/x.png" width="9" height="9"/><foreignObject width="9" height="9"><img xmlns="http://www.w3.org/1999/xhtml" src="x" onerror="window.hacked=1"/></foreignObject></svg>`,
  ),
};

const jobs: { name: string; text: string; fill: (page: Page) => Promise<void> }[] = [
  {
    name: "Website",
    text: "https://palavacorner.example/menu",
    fill: (page) => page.getByLabel("Website address").fill("palavacorner.example/menu"),
  },
  {
    name: "WhatsApp",
    text: "https://wa.me/231770000123?text=Hello%2C%20I%20want%20to%20order",
    async fill(page) {
      await page.getByLabel("WhatsApp number").fill("0770 000 123");
      await expect(page.getByText("The code will use +231 77 000 0123.")).toBeVisible();
      await page.getByLabel(/First message/).fill("Hello, I want to order");
    },
  },
  {
    name: "Call",
    text: "tel:+233240001234",
    async fill(page) {
      await page.getByLabel("Country").selectOption({ label: "+233 Ghana" });
      await page.getByLabel("Phone number").fill("024 000 1234");
    },
  },
  {
    name: "Text",
    text: "Kpɛlɛ, 100 % 🎉\nsecond line",
    fill: (page) => page.getByLabel("Your text").fill("Kpɛlɛ, 100 % 🎉\nsecond line"),
  },
  {
    name: "Wi-Fi",
    text: "WIFI:T:WPA;S:Palava Corner;P:rice\\;fish2026;;",
    async fill(page) {
      await page.getByLabel("Name of the Wi-Fi").fill("Palava Corner");
      await page.getByRole("textbox", { name: "Password" }).fill("rice;fish2026");
    },
  },
  {
    name: "Contact",
    text: "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Gaye;Comfort;;;\r\nFN:Comfort Gaye\r\nTEL;TYPE=CELL:+231770000119\r\nEND:VCARD",
    async fill(page) {
      await page.getByLabel("Name", { exact: true }).fill("Comfort Gaye");
      await page.getByLabel("Phone number").fill("0770000119");
    },
  },
  {
    name: "Email",
    text: "mailto:shop@palava.example?subject=Order",
    async fill(page) {
      await page.getByLabel("Email address").fill("shop@palava.example");
      await page.getByLabel(/Subject/).fill("Order");
    },
  },
];

test.describe("on a small phone", () => {
  test.use(smallPhone);

  for (const { name, text, fill } of jobs)
    test(`${name}: the downloaded picture is read by another program (TOOL-11)`, async ({
      page,
    }) => {
      await page.goto("/qr");
      await kind(page, name);
      await fill(page);
      await next(page);
      const { name: file, file: data } = await download(page);
      expect(file).toMatch(/^[A-Za-z0-9-]+-qr-code\.png$/);
      expect(data.length).toBeLessThan(120_000);
      for (const [how, view] of Object.entries(views))
        expect(await readCode(page, data, "image/png", view), how).toBe(text);
      await expect(page.getByRole("heading", { name: "Your QR code is saved" })).toBeVisible();
      await expect(page.getByText("Look in Files, then Downloads.")).toBeVisible();
    });

  test("with a logo and a color, as a picture and as SVG", async ({ page }) => {
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palavacorner.example");
    await openStyle(page);
    await page.locator('input[type="file"]').setInputFiles(badLogo);
    await expect(page.getByText("Covers 6% of the code")).toBeVisible();
    await page.getByRole("button", { name: "Plum" }).click();
    await page.getByRole("button", { name: "Large" }).click();
    await next(page);
    const picture = await download(page);
    for (const [how, view] of Object.entries(views))
      expect(await readCode(page, picture.file, "image/png", view), how).toBe(
        "https://palavacorner.example/",
      );
    await page.goBack();
    await page.getByRole("button", { name: "SVG" }).click();
    const drawing = await download(page);
    expect(drawing.name).toBe("Visit-our-website-qr-code.svg");
    const svg = drawing.file.toString();
    expect(svg).not.toMatch(
      /<script|<text|onload|foreignObject|example\.com|https?:\/\/(?!www\.w3)/,
    );
    expect(await readCode(page, drawing.file, "image/svg+xml")).toBe(
      "https://palavacorner.example/",
    );
    expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  });

  test("a yellow code waits, and one button repairs it (TOOL-11)", async ({ page }) => {
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palavacorner.example");
    await openStyle(page);
    await page.getByLabel("Own color").first().fill("#f2c94c");
    await expect(said(page, "It does not scan")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Next/ })).toBeHidden();
    await expect(page.getByText("This color is too light on white")).toBeVisible();
    // The address of the later step does not lead around it.
    await page.goto("/qr#ready");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Make a QR code");
    await page.getByRole("button", { name: "Use green on white" }).click();
    await expect(said(page, "It scans well")).toBeVisible();
  });

  test("light on dark is turned around, and faults are named in words (TOOL-07)", async ({
    page,
  }) => {
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palava corner");
    await page.getByLabel("Words under the code").focus();
    await expect(page.getByText(/does not look like a website address/)).toBeVisible();
    await expect(said(page, "Almost there")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Next/ })).toBeDisabled();
    await page.getByLabel("Website address").fill("palavacorner.example");
    await openStyle(page);
    await page.getByLabel("Own color").first().fill("#fdf6e3");
    await page.getByLabel("Own color").last().fill("#14532d");
    await page.getByRole("button", { name: "Swap the two colors" }).click();
    await expect(said(page, "It scans well")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from("this is not a picture"),
    });
    await expect(page.getByText(/not a picture we can open/)).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e470d0a1a0a00", "hex"),
    });
    await expect(page.getByText(/This picture is damaged/)).toBeVisible();
    // 60 bytes that say they are a picture of 30,000 by 30,000 points.
    const giant = Buffer.alloc(60);
    Buffer.from("89504e470d0a1a0a0000000d4948445200007530000075300806000000", "hex").copy(giant);
    giant.writeUInt32BE(crc32(giant.subarray(12, 29)), 29);
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: giant });
    await expect(page.getByText(/This picture is (too big|damaged)/)).toBeVisible();
  });

  test("the whole job works without internet, after opening it once (TOOL-03)", async ({
    page,
  }) => {
    await page.goto("/qr");
    await keptForOffline(page, "/qr");
    await warmed(page);
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByText("No internet, still works")).toBeVisible();
    await kind(page, "Call");
    await page.getByLabel("Phone number").fill("0770 000 119");
    await page.getByLabel("Words under the code").fill("Kpɛlɛ: ŋ̀ kɛ");
    await next(page);
    const { file } = await download(page);
    expect(await readCode(page, file, "image/png")).toBe("tel:+231770000119");
    // Also a window that was never opened before.
    await page.getByRole("button", { name: "Clear everything" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Clear everything" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.goto("/qr");
    await expect(page.getByLabel("Website address")).toHaveValue("");
    await expect(page.getByText("Your code comes here").first()).toBeVisible();
  });

  test("without the reader nothing is handed out, and it can be tried again", async ({
    browser,
    baseURL,
  }) => {
    // Without the service worker, which would hide the stopped file from this test.
    const context = await browser.newContext({ baseURL, ...smallPhone, serviceWorkers: "block" });
    const page = await context.newPage();
    // Only the file that holds the reader is stopped.
    let stopped = 0;
    let stop = true;
    await context.route(/_next\/static\/.*\.js/, async (route) => {
      const answer = await route.fetch();
      const body = await answer.text();
      if (stop && body.includes("topRightFinderPattern")) {
        stopped++;
        await route.abort();
      } else await route.fulfill({ response: answer, body });
    });
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palavacorner.example");
    await expect(said(page, "Not checked yet")).toBeVisible();
    expect(stopped).toBeGreaterThan(0);
    await expect(page.getByRole("button", { name: /^Next/ })).toBeHidden();
    stop = false;
    await page.getByRole("button", { name: "Try again" }).filter({ visible: true }).click();
    await expect(said(page, "It scans well")).toBeVisible();
    await context.close();
  });

  test("a text that no code can hold says so, and the logo gives way", async ({ page }) => {
    await page.goto("/qr");
    await kind(page, "WhatsApp");
    await page.getByLabel("WhatsApp number").fill("0770 000 123");
    await page.getByLabel(/First message/).fill("ɛ".repeat(300));
    await openStyle(page);
    await page.locator('input[type="file"]').setInputFiles(badLogo);
    await expect(page.getByText("There is too much in this code")).toBeVisible();
    await page.getByRole("button", { name: "Leave the logo out" }).click();
    await expect(page.getByText("There is too much in this code")).toBeVisible();
    await page.getByLabel(/First message/).fill("Hello");
    await expect(said(page, "It scans well")).toBeVisible();
  });

  test("a Wi-Fi password is kept only when asked", async ({ page }) => {
    const fill = async () => {
      await page.getByRole("textbox", { name: "Password" }).fill("rice&fish2026");
      await expect(said(page, "It scans well")).toBeVisible();
      await page.waitForTimeout(300);
    };
    await page.goto("/qr");
    await kind(page, "Wi-Fi");
    await page.getByLabel("Name of the Wi-Fi").fill("Palava Corner");
    await fill();
    await page.reload();
    await expect(page.getByLabel("Name of the Wi-Fi")).toHaveValue("Palava Corner");
    await expect(page.getByRole("textbox", { name: "Password" })).toHaveValue("");
    await page.getByLabel(/Keep the password on this phone/).check();
    await fill();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Password" })).toHaveValue("rice&fish2026");
  });

  test("sending uses the phone's own menu, or saves and explains (TOOL-06)", async ({ page }) => {
    await page.addInitScript(() => {
      Object.assign(navigator, {
        canShare: () => true,
        share: (data: { files: File[] }) => {
          document.title = `${data.files[0]?.name} ${data.files[0]?.type}`;
          return Promise.resolve();
        },
      });
    });
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palavacorner.example");
    await next(page);
    const send = page.getByRole("button", { name: "Send by WhatsApp or email" });
    await send.click();
    await expect(page).toHaveTitle("Visit-our-website-qr-code.png image/png");
    await page.evaluate(() => Object.assign(navigator, { canShare: () => false }));
    await Promise.all([page.waitForEvent("download"), send.click()]);
    await expect(page.getByText(/This browser cannot send files itself/)).toBeVisible();
  });

  test("nothing of it leaves the phone (TOOL-01)", async ({ browser, baseURL }) => {
    const watch = await watchedBrowser(browser, { baseURL, ...smallPhone, acceptDownloads: true });
    const page = await watch.context.newPage();
    await page.goto("/qr");
    await kind(page, "Wi-Fi");
    await page.getByLabel("Name of the Wi-Fi").fill("SecretNetworkZebra");
    await page.getByRole("textbox", { name: "Password" }).fill("hidden-pass-Okapi");
    await page.getByLabel("Words under the code").fill("Mongoose words");
    await openStyle(page);
    await page.locator('input[type="file"]').setInputFiles(badLogo);
    await expect(page.getByText("Covers 6% of the code")).toBeVisible();
    await next(page);
    await download(page);
    await page.waitForTimeout(500);
    expect(watch.sent.length).toBeGreaterThan(5);
    expect(
      leaks(watch.sent, ["SecretNetworkZebra", "hidden-pass-Okapi", "Mongoose", "hacked"]),
    ).toEqual([]);
    expect(notAllowed(watch.sent)).toEqual([]);
    expect(await page.evaluate(() => "hacked" in window)).toBe(false);
    await watch.close();
  });

  test("the preview follows quickly on a slow phone (TOOL-02)", async ({ page }) => {
    await page.goto("/qr");
    const box = page.getByLabel("Website address");
    await box.fill("palavacorner.example");
    await expect(said(page, "It scans well")).toBeVisible();
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const picture = () =>
      page
        .locator("canvas")
        .first()
        .evaluate((c: HTMLCanvasElement) => c.toDataURL().length + c.toDataURL().slice(200, 1200));
    const before = await picture();
    const started = Date.now();
    await box.pressSequentially("/a");
    await expect.poll(picture, { intervals: [20] }).not.toBe(before);
    const took = Date.now() - started;
    process.stdout.write(`preview after ${took} ms\n`);
    // Two letters, the drawing and the way back to this test.
    expect(took).toBeLessThan(1000);
  });
});

test("every state is easy to reach at every width (TOOL-08)", async ({ page }) => {
  await page.goto("/qr");
  await page.getByRole("button", { name: "It is mine. Save my work here." }).click();
  const look = async () => {
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
    }
  };
  await kind(page, "Contact");
  await page.getByLabel("Name", { exact: true }).fill("Comfort Gaye");
  await page.getByLabel("Phone number").fill("0770000119");
  await page.locator('input[type="file"]').setInputFiles(badLogo);
  await page.getByLabel("Own color").first().fill("#f2c94c");
  await expect(said(page, "It does not scan")).toBeVisible();
  await look();
  await page.getByRole("button", { name: "Use green on white" }).click();
  await next(page);
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
  await look();
  // The link for keyboards leads to the content, not out of this step.
  await page.getByRole("link", { name: "Skip to main content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your QR code is ready");
  await download(page);
  await look();
  // The phone's Back button goes one step back, not away. The first time only to "#main".
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your QR code is ready");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Make a QR code");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Comfort Gaye");
});
