// What search engines and WhatsApp find (block 12 of docs/tools-plan.md).
import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
} from "../helpers";

test("every page in the sitemap has its own words and a picture to share", async ({ request }) => {
  const list = await (await request.get("/sitemap.xml")).text();
  const paths = [...list.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
  expect(paths).toHaveLength(11);
  const seen = new Set<string>();
  for (const path of paths) {
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(200);
    const page = await answer.text();
    const read = (pattern: RegExp) => pattern.exec(page)?.[1] ?? "";
    const canonical = read(/<link rel="canonical" href="([^"]+)"/);
    expect(new URL(canonical).pathname, path).toBe(path);
    expect(page, path).not.toContain('name="robots"');
    for (const words of [read(/<title>([^<]+)</), read(/name="description" content="([^"]+)"/)]) {
      expect(words, path).not.toBe("");
      expect(seen, words).not.toContain(words);
      seen.add(words);
    }
    // WhatsApp shows only pictures below 300 KB for sure.
    const picture = new URL(read(/property="og:image" content="([^"]+)"/)).pathname;
    const image = await request.get(picture);
    expect(image.headers()["content-type"]).toBe("image/png");
    const bytes = await image.body();
    expect(bytes.length).toBeLessThan(300_000);
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
    // The structured data is whole, and says only what stands on the page.
    if (path === "/privacy") continue;
    const data = JSON.parse(read(/<script type="application\/ld\+json">(.+?)<\/script>/)) as {
      "@graph": { "@type": string; mainEntity?: { name: string }[] }[];
    };
    for (const { name } of data["@graph"].flatMap(({ mainEntity }) => mainEntity ?? []))
      expect(page, name).toContain(`>${name}`);
  }
});

test("pages about a person stay out of search engines", async ({ page, request }) => {
  for (const path of ["/account", "/stop"]) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
  const rules = await (await request.get("/robots.txt")).text();
  expect(rules).toContain("Disallow: /api/");
  expect(rules).toContain("/sitemap.xml");
});

test("the questions open with a tap, and only stand under the first step (TOOL-08)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/qr");
  const question = page.getByText("Is it safe to put my Wi‑Fi password in a code?");
  const answer = page.getByText("Everyone who scans the code can join");
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
  await page.goto("/invoices");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await page.goto("/invoices#list");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeHidden();
});
