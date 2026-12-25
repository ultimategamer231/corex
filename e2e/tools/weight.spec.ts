import { expect, test } from "@playwright/test";
import { keptForOffline, type Sent, warmed, watchedBrowser } from "./network";

/**
 * What a page may load, in kilobytes, compressed as the browser receives it
 * (docs/tools-plan.md, section 5). `later` may come on top once the page is ready for use:
 * the letters of a document and the code reader, so that the work also ends offline.
 */
const limits: { path: string; first: number; later: number }[] = [
  { path: "/", first: 380, later: 0 },
  { path: "/qr", first: 420, later: 60 },
  { path: "/invoices", first: 440, later: 150 },
  { path: "/cv", first: 440, later: 210 },
];

const kilobytes = (sent: Sent[]) =>
  Math.round(sent.reduce((sum, request) => sum + request.bytes, 0) / 1024);

for (const { path, first, later } of limits)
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
    await watch.close();
  });
