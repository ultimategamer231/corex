import { expect, test } from "@playwright/test";
import { makePdf } from "../../apps/tools/lib/pdf/testing";
import { keptForOffline, type Sent, warmed, watchedBrowser } from "./network";

/**
 * What a page may load, in kilobytes, compressed as the browser receives it
 * (docs/tools-plan.md, section 5). `later` may come on top once the page is ready for use:
 * the letters of a document and the code reader, so that the work also ends offline.
 * `opened` comes once, when somebody opens the first PDF: the two PDF packages.
 */
const limits: { path: string; first: number; later: number; opened?: number }[] = [
  { path: "/", first: 380, later: 0 },
  { path: "/qr", first: 420, later: 60 },
  { path: "/invoices", first: 440, later: 150 },
  { path: "/cv", first: 440, later: 210 },
  { path: "/pdf", first: 380, later: 0 },
  { path: "/pdf/photos", first: 400, later: 60 },
  { path: "/pdf/order", first: 400, later: 60, opened: 780 },
  { path: "/pdf/join", first: 400, later: 60, opened: 780 },
  { path: "/pdf/split", first: 400, later: 60, opened: 780 },
  { path: "/pdf/pictures", first: 400, later: 60, opened: 520 },
];

const kilobytes = (sent: Sent[]) =>
  Math.round(sent.reduce((sum, request) => sum + request.bytes, 0) / 1024);

for (const { path, first, later, opened } of limits)
  test(`${path} loads at most ${first} KB on a first visit (TOOL-02)`, async ({
    browser,
    baseURL,
  }, info) => {
    const watch = await watchedBrowser(browser, {
      baseURL,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 360, height: 760 },
    });
    const page = await watch.context.newPage();
    await page.goto(path);
    // The service worker and the page it keeps count too.
    await keptForOffline(page, path);
    if (later) await warmed(page);
    await page.waitForLoadState("networkidle");
    const began = await page.evaluate(
      () =>
        performance.timeOrigin +
        (performance.getEntriesByName("corex-tools-warm")[0]?.startTime ?? Infinity),
    );
    const total = kilobytes(watch.sent);
    const before = kilobytes(watch.sent.filter((request) => request.at < began));
    info.annotations.push({ type: "KB", description: `${before} of ${total}` });
    process.stdout.write(`${path}: ${before} KB, with the later parts ${total} KB\n`);
    const largest = watch.sent
      .toSorted((a, b) => b.bytes - a.bytes)
      .slice(0, 12)
      .map((r) => `${Math.round(r.bytes / 1024)} KB ${r.url.pathname}`)
      .join("\n");
    expect(before, largest).toBeGreaterThan(50);
    expect(before, largest).toBeLessThanOrEqual(first);
    expect(total, largest).toBeLessThanOrEqual(first + later);
    // The PDF packages are the only files of this size, and stay away until a PDF is opened.
    const heavy = watch.sent.filter((r) => /pdf.*worker|pdf-files/.test(r.url.pathname));
    expect(heavy.map((r) => r.url.pathname)).toEqual([]);
    expect(Math.max(...watch.sent.map((r) => r.bytes)) / 1024, largest).toBeLessThan(120);
    if (opened) {
      const from = watch.sent.length;
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles({
          name: "a.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from(await makePdf({ pages: ["One", "Two"] })),
        });
      await expect(page.getByText("a.pdf")).toBeVisible();
      if (path !== "/pdf/join" && path !== "/pdf/pictures")
        await expect(page.locator("main li img").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      const more = watch.sent.slice(from);
      const isLetters = (r: Sent) => r.url.pathname.startsWith("/pdf-files/");
      const extra = kilobytes(more.filter((r) => !isLetters(r)));
      // Only for a file that names letters without having them inside, like this one.
      const letters = kilobytes(more.filter(isLetters));
      process.stdout.write(`${path}: a PDF is opened: ${extra} KB more, letters ${letters} KB\n`);
      expect(extra).toBeGreaterThan(100);
      expect(total + extra).toBeLessThanOrEqual(first + opened);
      expect(letters).toBeLessThanOrEqual(150);
    }
    await watch.close();
  });
