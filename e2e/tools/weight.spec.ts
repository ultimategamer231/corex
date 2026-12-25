import { expect, test } from "@playwright/test";
import { keptForOffline, type Sent, watchedBrowser } from "./network";

/**
 * What a page may load, in kilobytes, compressed as the browser receives it
 * (docs/tools-plan.md, section 5). `later` is loaded once the person starts to work.
 */
const limits: { path: string; first: number; later?: number }[] = [
  { path: "/", first: 380 },
  { path: "/qr", first: 420 },
];

const kilobytes = (sent: Sent[]) =>
  Math.round(sent.reduce((sum, request) => sum + request.bytes, 0) / 1024);

for (const { path, first } of limits)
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
    await page.waitForLoadState("networkidle");
    const total = kilobytes(watch.sent);
    info.annotations.push({ type: "KB", description: String(total) });
    process.stdout.write(`${path}: ${total} KB\n`);
    const largest = watch.sent
      .toSorted((a, b) => b.bytes - a.bytes)
      .slice(0, 12)
      .map((r) => `${Math.round(r.bytes / 1024)} KB ${r.url.pathname}`)
      .join("\n");
    expect(total, largest).toBeGreaterThan(50);
    expect(total, largest).toBeLessThanOrEqual(first);
    await watch.close();
  });
