import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";

/** Every public page of the website (SPEC.md 6.7). */
const routes = [
  { path: "/", name: "home" },
  { path: "/software", name: "software" },
  { path: "/software/school", name: "school" },
  { path: "/software/clinic", name: "clinic" },
  { path: "/software/finance", name: "finance" },
  { path: "/software/loyalty", name: "loyalty" },
  { path: "/software/church", name: "church" },
  { path: "/software/hotel", name: "hotel" },
  { path: "/software/on-request", name: "on-request" },
  { path: "/services/ai-automation", name: "ai-automation" },
  { path: "/services/it-consultancy", name: "it-consultancy" },
  { path: "/services/training", name: "training" },
  { path: "/pricing", name: "pricing" },
  { path: "/about", name: "about" },
  { path: "/contact", name: "contact" },
  { path: "/legal/terms", name: "terms" },
  { path: "/legal/privacy", name: "privacy" },
  { path: "/legal/license", name: "license" },
];

for (const route of routes) {
  test.describe(`${route.name} page`, () => {
    for (const width of widths) {
      test(`is accessible and fits at ${width}px`, async ({ page }, testInfo) => {
        await setWidth(page, width);
        const response = await page.goto(route.path);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expectNoSeriousA11yViolations(page);
        await expectNoHorizontalOverflow(page);
        await expectTouchTargets(page);
        if (width === 390 || width === 1440)
          await saveScreenshot(page, testInfo, `web-${route.name}-${width}`);
      });
    }
  });
}

test("every page has a unique title, description and canonical link", async ({ page }) => {
  const titles = new Set<string>();
  for (const route of routes) {
    await page.goto(route.path);
    const title = await page.title();
    expect(title, route.path).not.toBe("");
    titles.add(title);
    await expect(page.locator('meta[name="description"]'), route.path).toHaveAttribute(
      "content",
      /.{20,}/,
    );
    await expect(page.locator('link[rel="canonical"]'), route.path).toHaveAttribute(
      "href",
      new RegExp(`${route.path === "/" ? "" : route.path}$`),
    );
  }
  expect(titles.size).toBe(routes.length);
});

test("every page carries the share image, valid structured data and a short description", async ({
  page,
}) => {
  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.locator('meta[property="og:image"]'), route.path).toHaveAttribute(
      "content",
      /opengraph-image/,
    );
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description?.length ?? 0, route.path).toBeLessThanOrEqual(160);
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const types = blocks.flatMap((b) => {
      const data = JSON.parse(b) as { "@type"?: unknown; "@graph"?: { "@type": unknown }[] };
      return data["@graph"] ? data["@graph"].map((n) => n["@type"]) : [data["@type"]];
    });
    expect(JSON.stringify(types), route.path).toContain("Organization");
  }
});

test("search engines and AI assistants get robots rules, a sitemap and llms.txt", async ({
  request,
}) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap:");
  expect(robots).toContain("GPTBot");
  expect(robots).not.toMatch(/Disallow: \/\s*$/m);
  const llms = await request.get("/llms.txt");
  expect(llms.headers()["content-type"]).toContain("text/plain");
  const text = await llms.text();
  expect(text).toContain("# Corex Digital Solutions");
  expect(text).toContain("/software/school");
  const image = await request.get("/opengraph-image");
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("links to WhatsApp and phone with the primary number", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Talk to us on WhatsApp" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/231770021026\?text=/,
  );
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "+231 775 178 905" })).toHaveAttribute(
    "href",
    "tel:+231775178905",
  );
  await expect(footer.getByRole("link", { name: "+231 777 352 002" })).toHaveAttribute(
    "href",
    "tel:+231777352002",
  );
});

test("demo buttons go straight to a demo's sign-in page", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Try the demo of School Management" }),
  ).toHaveAttribute("href", /^https:\/\/demo-school\.[^/]+\/login$/);
  await page.goto("/software/school");
  await expect(page.getByRole("link", { name: "Try the demo", exact: true })).toHaveAttribute(
    "href",
    /^https:\/\/demo-school\.[^/]+\/login$/,
  );
  await expect(page.getByRole("link", { name: "Try the College demo" })).toHaveAttribute(
    "href",
    /^https:\/\/demo-college\.[^/]+\/login$/,
  );
  for (const path of ["/", "/software", "/software/clinic"]) {
    await page.goto(path);
    await expect(page.getByText(/resets? every night/i)).toHaveCount(0);
  }
});

test("Customer Loyalty shows its prices and opens its demo", async ({ page }) => {
  await page.goto("/software/loyalty");
  const row = page.getByRole("row", { name: /Customer Loyalty/ });
  await expect(row).toContainText("$600");
  await expect(row).toContainText("$450");
  await expect(row).toContainText("$1,500");
  await expect(page.getByText("$45 a month, plus $150 setup")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ask for a demonstration" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Try the demo", exact: true })).toHaveAttribute(
    "href",
    /^https:\/\/demo-loyalty\.[^/]+\/login$/,
  );
  await expect(page.getByRole("link", { name: "Try the Loyalty demo" })).toHaveAttribute(
    "href",
    /^https:\/\/demo-loyalty\.[^/]+\/login$/,
  );
});

test("Church Management is a system of its own, with its prices and its demo", async ({ page }) => {
  await page.goto("/software/church");
  const row = page.getByRole("row", { name: /Church Management/ });
  for (const price of ["$950", "$450", "$2,200"]) await expect(row).toContainText(price);
  await expect(page.getByText("$70 a month, plus $200 setup")).toBeVisible();
  await expect(page.getByText("$400 a year or $40 a month")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ask for a demonstration" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Try the Church demo" })).toHaveAttribute(
    "href",
    /^https:\/\/demo-church\.[^/]+\/login$/,
  );
  await page.goto("/software/on-request");
  await expect(page.getByRole("heading", { name: "Church Management" })).toHaveCount(0);
  await page.goto("/contact?product=church");
  await expect(page.locator("#f-product")).toHaveValue("church");
});

test("Hotel & Guesthouse Management has its prices, its features and a way to ask", async ({
  page,
}) => {
  await page.goto("/software/hotel");
  const row = page.getByRole("row", { name: /Hotel & Guesthouse Management/ });
  for (const price of ["$1,100", "$350", "$2,500"]) await expect(row).toContainText(price);
  await expect(page.getByText("$75 a month, plus $150 setup")).toBeVisible();
  await expect(page.getByText("$400 a year or $40 a month")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose your features" })).toBeVisible();
  // Until the demo has its address, its buttons ask for a demonstration.
  await expect(page.getByRole("link", { name: "Try the Hotel demo" })).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Ask for a demonstration" }).first(),
  ).toHaveAttribute("href", /^https:\/\/wa\.me\//);
  await page.goto("/software/on-request");
  await expect(page.getByRole("heading", { name: "Hotel & Guesthouse" })).toHaveCount(0);
  await page.goto("/contact?product=hotel");
  await expect(page.locator("#f-product")).toHaveValue("hotel");
});

// One test for each width, so each starts with an empty browser cache: the home page is
// refreshed in the background, and Chromium never reports that second request as finished.
for (const width of [390, 768, 1440]) {
  test(`the home page shows three systems, and the rest without leaving it, at ${width}px`, async ({
    page,
  }, testInfo) => {
    await setWidth(page, width);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const church = page.getByRole("heading", { level: 3, name: "Church Management" });
    await expect(
      page.getByRole("heading", { level: 3, name: "Financial Management" }),
    ).toBeVisible();
    await expect(church).toBeHidden();
    const more = page.getByRole("button", {
      name: "Show 3 more: Customer Loyalty, Church Management and Hotel & Guesthouse Management",
    });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(church).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    const fewer = page.getByRole("button", { name: "Show fewer systems" });
    await expect(fewer).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await saveScreenshot(page, testInfo, `systems-${width}`);
    await fewer.click();
    await expect(church).toBeHidden();
  });
}

test("Try a live demo lets a visitor choose a system", async ({ page }, testInfo) => {
  // Without this route Chromium answers the second visit from its own cache and refreshes
  // it in the background, which "networkidle" waits for without end. Only the local server
  // allows that: Vercel tells browsers to ask every time.
  await page.route("**/*", (route) => route.continue());
  for (const width of [390, 1440]) {
    await setWidth(page, width);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    if (width === 390) await page.getByRole("button", { name: /menu/i }).click();
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Try a live demo" })
      .filter({ visible: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Which system would you like to try?" });
    const hrefs = await dialog
      .getByRole("link")
      .evaluateAll((all) => all.map((el) => el.getAttribute("href")));
    expect(hrefs).toHaveLength(5);
    for (const [i, name] of ["school", "clinic", "finance", "loyalty", "church"].entries()) {
      expect(hrefs[i]).toMatch(new RegExp(`^https://demo-${name}\\.[^/]+/login$`));
    }
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await saveScreenshot(page, testInfo, `try-demo-${width}`);
    // A small phone: the last choice can still be reached.
    await page.setViewportSize({ width, height: 560 });
    const last = dialog.getByRole("link").last();
    await expect(async () => {
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 1, timeout: 500 });
    }).toPass({ timeout: 5_000 });
  }
});

test("skip link moves focus to the main content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("draft case studies stay hidden in production", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Our work" })).toHaveCount(0);
  expect((await page.goto("/work"))?.status()).toBe(404);
  expect((await page.goto("/work/sample-use-case-1"))?.status()).toBe(404);
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("/work");
  expect(sitemap).toContain("/legal/privacy");
});

test("unknown pages show the not found page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("sends the security headers", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("the phone menu keeps Software and Services closed until tapped", async ({ page }) => {
  await setWidth(page, 390);
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Hospital & Clinic Management" })).toBeHidden();
  await menu.getByRole("button", { name: "Software" }).click();
  await expect(menu.getByRole("link", { name: "Hospital & Clinic Management" })).toBeVisible();
  // Opening Services closes Software: one group at a time.
  await menu.getByRole("button", { name: "Services" }).click();
  await expect(menu.getByRole("link", { name: "Hospital & Clinic Management" })).toBeHidden();
  await expect(menu.getByRole("link", { name: "IT Consultancy" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("desktop menus open when the mouse points at them", async ({ page }) => {
  await setWidth(page, 1440);
  await page.goto("/");
  const nav = page.getByRole("banner").getByRole("navigation", { name: "Main" });
  await nav.getByRole("button", { name: "Software" }).hover();
  await expect(page.getByRole("menuitem", { name: /Hospital & Clinic Management/ })).toBeVisible();
  await nav.getByRole("button", { name: "Services" }).hover();
  await expect(page.getByRole("menuitem", { name: /IT Consultancy/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Hospital & Clinic Management/ })).toBeHidden();
});

test("the hero fits a 13 inch laptop screen without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/");
  const hero = page.locator("main section").first();
  const box = await hero.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(650);
});

test("a tapped link shows the loading bar until the next page arrives", async ({ page }) => {
  // Slow the next page (and its loading in advance) down so the wait can be seen.
  await page.route(/\/pricing/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/");
  await page.locator('#main a[href="/pricing"]').first().click();
  await expect(page.getByText("Loading page")).toBeAttached({ timeout: 1000 });
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByText("Loading page")).not.toBeAttached();
});
