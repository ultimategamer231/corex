import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";

/** Every page of the Business Hub (docs/business-hub-plan.md). */
const routes = [
  { path: "/hub", name: "hub" },
  { path: "/hub/loan-calculator", name: "loan calculator" },
  { path: "/hub/plan-cost", name: "plan cost" },
  { path: "/hub/usd-and-lrd-cashbook", name: "cashbook guide" },
  { path: "/hub/start-a-susu-business", name: "susu guide" },
  { path: "/hub/tuition-collection", name: "tuition guide" },
  { path: "/hub/tuition-tracker", name: "free file" },
  { path: "/hub/multi-currency-cashbook", name: "paid file" },
  { path: `/hub/order/${link("ready", "look")}`, name: "download link" },
  { path: `/hub/order/${link("expired")}`, name: "ended link" },
  { path: `/hub/preview/${link("preview")}`, name: "preview" },
];

/** A personal link of the test files (apps/web/lib/hub/memory-store.ts). */
function link(state: "ready" | "used" | "expired" | "refunded" | "preview", use = "") {
  return `test-${state}-${use}`.padEnd(43, "x");
}

/**
 * The build has no database, so ready-made pages first show without files. They are made
 * again in the background once they are 2 minutes old: exactly how a change in Corex
 * Admin reaches the website.
 */
async function openWithFiles(page: Page, path: string, file: string) {
  await expect
    .poll(
      async () => {
        await page.goto(path);
        return page.getByRole("link", { name: file }).count();
      },
      { timeout: 160_000, intervals: [500, 1000, 5000] },
    )
    .toBeGreaterThan(0);
}

for (const route of routes) {
  test.describe(`${route.name} page`, () => {
    for (const width of widths) {
      test(`is accessible and fits at ${width}px`, async ({ page }, testInfo) => {
        test.setTimeout(200_000);
        await setWidth(page, width);
        if (route.path === "/hub") await openWithFiles(page, route.path, "Susu contribution");
        else await page.goto(route.path);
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

test("the hub has its own header and footer, and a way back to the website", async ({ page }) => {
  await page.goto("/hub");
  const header = page.getByRole("banner");
  await expect(header).toHaveCount(1);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(header.getByRole("navigation", { name: "Business Hub" })).toBeVisible();
  await expect(header.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await header.getByRole("button", { name: "Try a demo" }).click();
  await expect(
    page.getByRole("dialog", { name: "Which system would you like to try?" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await header.getByRole("link", { name: "Corex website" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Business Hub", exact: true }).click();
  await expect(page).toHaveURL("/hub");
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
});

test("search finds a tool by other words, and says when nothing matches", async ({ page }) => {
  await page.goto("/pricing");
  await page.goto("/hub/no-such-tool");
  await page.getByRole("banner").getByRole("link", { name: "Search the tools" }).click();
  const field = page.getByRole("searchbox", { name: "Search" });
  await expect(field).toBeFocused();
  await field.fill("borrow");
  const list = page.locator("#tools");
  await expect(list.getByRole("status")).toHaveText("1 tool found");
  await expect(list.getByRole("link", { name: /Loan repayment calculator/ })).toBeVisible();
  await expect(list.getByRole("link", { name: /cashbook/ })).toHaveCount(0);
  await field.fill("helicopter");
  await expect(list.getByText("Nothing matches that.")).toBeVisible();
  await list.getByRole("button", { name: "Show everything" }).click();
  await expect(field).toBeFocused();
  await expect(list.getByRole("link", { name: /tuition collection/ })).toBeVisible();
});

test("jobs open one at a time, also with the keyboard", async ({ page }) => {
  await page.goto("/hub");
  const jobs = page.getByRole("tablist", { name: "Choose a job" });
  await expect(page.getByText("See who has paid, who is late")).toBeVisible();
  await jobs.getByRole("tab", { name: "School fees" }).click();
  await expect(page.getByText("See what every family still owes")).toBeVisible();
  await expect(page.getByText("See who has paid, who is late")).toBeHidden();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("Two currencies in one drawer")).toBeVisible();
  await expect(page.getByRole("link", { name: "Financial Management demo" })).toHaveAttribute(
    "href",
    /^https:\/\/demo-finance\./,
  );
});

test("the menu on a phone lists the types and closes after a choice", async ({ page }) => {
  await setWidth(page, 390);
  await page.goto("/hub");
  await page.getByRole("button", { name: "Menu" }).click();
  await expectNoSeriousA11yViolations(page);
  await expectTouchTargets(page);
  await page
    .getByRole("navigation", { name: "Business Hub" })
    .getByRole("link", { name: /Calculators/ })
    .click();
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Calculators" })).toBeInViewport();
});

test("an unknown address in the hub is a real 404 with the hub's menu", async ({ page }) => {
  for (const path of ["/hub/no-such-tool", "/hub/a/b/c"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("We could not find that tool");
    await expect(page.getByRole("navigation", { name: "Business Hub" })).toBeVisible();
  }
});

test("the website's menu fits on one line at every width, with and without Our work", async ({
  page,
}) => {
  for (const width of [1024, 1100, 1279, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pricing");
    // Some computers draw letters a little wider than the test's browser, GitHub's among them.
    await page.addStyleTag({
      content: "header a, header button { letter-spacing: 0.55px !important; }",
    });
    for (const withWork of [false, true]) {
      // "Our work" shows once a project is published. This is the menu it then has.
      if (withWork)
        await page.getByRole("navigation", { name: "Main" }).evaluate((nav) => {
          nav.dataset.full = "true";
          nav.querySelector('a[href="/"]')?.remove();
          const pricing = nav.querySelector('a[href="/pricing"]');
          const work = pricing?.cloneNode(true) as HTMLElement;
          work.textContent = "Our work";
          pricing?.before(work);
        });
      const overlap = await page.getByRole("navigation", { name: "Main" }).evaluate((nav) => {
        const bar = nav.parentElement as HTMLElement;
        const actions = nav.nextElementSibling as HTMLElement;
        const edge =
          bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
        const heights = [...nav.querySelectorAll("a, button")].map((e) => e.clientHeight);
        return {
          intoActions: nav.getBoundingClientRect().right > actions.getBoundingClientRect().left,
          pastEdge: Math.round(actions.getBoundingClientRect().right - edge) > 0,
          tallest: Math.max(...heights),
        };
      });
      expect(overlap, `${width}px, Our work ${withWork}`).toEqual({
        intoActions: false,
        pastEdge: false,
        tallest: 44,
      });
    }
  }
});

test("the homepage leads to the hub", async ({ page }) => {
  await page.goto("/");
  const band = page.getByRole("region", { name: "Not ready for software? Start here." });
  await expect(band.getByRole("listitem")).toHaveCount(3);
  await expect(band.getByRole("link", { name: /Loan repayment calculator/ })).toHaveAttribute(
    "href",
    "/hub/loan-calculator",
  );
  await band.getByRole("link", { name: "Open the Business Hub" }).click();
  await expect(page).toHaveURL("/hub");
});

test("the sitemap has every tool with its own date, and llms.txt lists them", async ({
  request,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toMatch(/\/hub\/loan-calculator<\/loc>\s*<lastmod>2026-12-24<\/lastmod>/);
  expect(sitemap).toMatch(/\/hub<\/loc>/);
  const llms = await (await request.get("/llms.txt")).text();
  expect(llms).toContain("## Business Hub");
  expect(llms).toContain("/hub/usd-and-lrd-cashbook");
});

test("the first release shows no trace of what comes later", async ({ page }) => {
  for (const path of ["/", "/hub"]) {
    await page.goto(path);
    const html = await page.content();
    expect(html, path).not.toMatch(/coming soon|handbook/i);
    await expect(page.getByRole("textbox", { name: /email/i })).toHaveCount(0);
  }
});

test("a loan typed on the front page opens in the full calculator", async ({ page }) => {
  await page.goto("/hub");
  await page.getByRole("link", { name: "Work out a loan" }).click();
  const loan = page.getByRole("region", { name: "Loan calculator" });
  await expect(loan.getByRole("status")).toContainText("$92.30");
  await loan.getByLabel("Loan amount in US dollars").fill("1,200");
  await loan.getByLabel("Months to repay").fill("12");
  await expect(loan.getByRole("status")).toContainText("$120.55");
  await loan.getByRole("link", { name: "See every payment" }).click();
  await expect(page).toHaveURL(/\/hub\/loan-calculator\?amount=1%2C200&rate=3&months=12$/);
  await expect(page.getByLabel("Loan amount")).toHaveValue("1,200");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(13);
});

test("the loan calculator compares both kinds of interest and explains a wrong number", async ({
  page,
}) => {
  await page.goto("/hub/loan-calculator");
  const result = page.getByRole("status");
  await expect(result).toContainText("$92.30");
  await expect(result).toContainText("The last payment is $92.29");
  await expect(page.getByText("Flat interest at the same rate costs $36.21 more.")).toBeVisible();

  await page.getByRole("button", { name: /^Flat/ }).click();
  await expect(result).toContainText("$98.33");
  await expect(result).toContainText("$90.00 interest");
  await page.getByRole("button", { name: "LRD" }).click();
  await expect(result).toContainText("L$98.33");

  await page.getByLabel("Months").fill("61");
  await expect(page.getByText("Type a whole number from 1 to 60.")).toBeVisible();
  await expect(page.getByLabel("Months")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("table")).toBeHidden();
  await page.getByLabel("Months").fill("60");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(61);
});

test("large LRD amounts fit on a phone", async ({ page }) => {
  await setWidth(page, 360);
  await page.goto("/hub/loan-calculator?amount=88888500&rate=3&months=1");
  await page.getByRole("button", { name: "LRD" }).click();
  await expect(page.getByRole("status")).toContainText("L$91,555,155.00");
  await expectNoHorizontalOverflow(page);
  // Every amount is inside its own box, so nothing is cut off.
  const cut = await page
    .locator("main span.whitespace-nowrap")
    .evaluateAll((all) =>
      all
        .filter((el) => el.scrollWidth > (el.parentElement?.clientWidth ?? 0) + 1)
        .map((el) => el.textContent),
    );
  expect(cut).toEqual([]);
});

test("the plan calculator covers every system on the Pricing page", async ({ page }) => {
  await page.goto("/pricing");
  const names = await page
    .getByRole("region", { name: "Starting prices" })
    .getByRole("rowheader")
    .allTextContents();
  expect(names.length).toBeGreaterThan(5);

  await page.goto("/hub/plan-cost");
  const system = page.getByLabel("System");
  await expect(system.locator("option")).toHaveText(names);
  const result = page.getByRole("status");
  await expect(result).toContainText("Managed costs $1,620 less");

  await system.selectOption({ label: "Hospital & Clinic Management" });
  await expect(page.getByText("are quoted separately")).toBeVisible();

  await system.selectOption({ label: "Church Management" });
  await expect(page.getByText("are quoted separately")).toBeHidden();
  await expect(page.getByLabel("Support and updates (USD)")).toHaveValue("400");
  await page.getByRole("button", { name: "By the month" }).click();
  await expect(page.getByRole("row", { name: /^Year 1/ })).toContainText("$1,040");
  await expect(page.getByRole("link", { name: "Get an exact quote" })).toHaveAttribute(
    "href",
    "/contact?product=church",
  );

  await page.getByLabel("Server, domain and backups (USD)").fill("0");
  await page.getByLabel("Support and updates (USD)").fill("0");
  await page.getByLabel(/Years you will use it/).fill("7");
  await expect(result).toContainText("Handover costs");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(8);
});

test("a free file downloads through a plain link that nothing fetches early", async ({ page }) => {
  const early: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/hub/download/")) early.push(request.url());
  });
  await page.goto("/hub/tuition-tracker");
  await page.waitForLoadState("networkidle");
  const button = page.getByRole("link", { name: "Download free for Excel" });
  await button.hover();
  await page.waitForTimeout(500);
  expect(early).toEqual([]);
  await expect(button).toHaveAttribute("rel", "nofollow");

  const answer = await page.request.get("/hub/download/tuition-tracker", { maxRedirects: 0 });
  expect(answer.status()).toBe(303);
  expect(answer.headers()["location"]).toMatch(/tuition-tracker\.xlsx$/);
  expect(answer.headers()["x-robots-tag"]).toContain("noindex");
  expect(answer.headers()["cache-control"]).toBe("no-store");
  expect(await (await page.request.get("/robots.txt")).text()).toContain("/hub/download/");
  // A browser that fetches ahead does not count as a download.
  const ahead = await page.request.get("/hub/download/tuition-tracker", {
    maxRedirects: 0,
    headers: { "Sec-Purpose": "prefetch" },
  });
  expect(ahead.status()).toBe(503);
});

test("a paid file is ordered by message and has no address of its own", async ({ page }) => {
  await page.goto("/hub/multi-currency-cashbook");
  const order = page.getByRole("link", { name: "Order on WhatsApp" });
  const message = decodeURIComponent((await order.getAttribute("href")) ?? "");
  expect(message).toContain("Multi-currency cashbook ($9)");
  await expect(page.getByRole("link", { name: /download/i })).toHaveCount(0);
  expect(await page.content()).not.toMatch(/\.example\.test|\/hub\/download\/multi/);
  for (const address of ["multi-currency-cashbook", "draft-tool", "nope", "..%2f..%2fsecret"]) {
    const answer = await page.request.get(`/hub/download/${address}`, { maxRedirects: 0 });
    expect(answer.status(), address).toBe(303);
    expect(answer.headers()["location"], address).toMatch(/^\/hub\/[a-z0-9.%-]+$/i);
  }
});

test("a draft, a guess and an ended link give nothing", async ({ page }) => {
  for (const path of [
    "/hub/draft-tool",
    "/hub/order/nope",
    `/hub/order/${"A".repeat(43)}`,
    `/hub/preview/${"A".repeat(43)}`,
    "/hub/picture/00000000-0000-4000-8000-000000000000",
  ])
    expect((await page.request.get(path)).status(), path).toBe(404);
  for (const [state, heading] of [
    ["used", "All downloads are used"],
    ["expired", "This link has ended"],
    ["refunded", "This order was refunded"],
  ] as const) {
    await page.goto(`/hub/order/${link(state)}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download" })).toHaveCount(0);
  }
});

test("only the Download button uses up a personal link", async ({ page }) => {
  const path = `/hub/order/${link("ready", "button")}`;
  // WhatsApp and people open the page as often as they like. One visit is in the browser: on
  // a second one it can count finished requests as open, and "networkidle" never comes.
  for (let i = 0; i < 3; i++) expect((await page.request.get(path)).status()).toBe(200);
  await page.goto(path, { waitUntil: "networkidle" });
  await expect(page.getByText(/^5 downloads left/)).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");

  await page.route("https://files.example.test/**", (route) =>
    route.fulfill({
      body: "a file",
      headers: { "Content-Disposition": 'attachment; filename="multi-currency-cashbook.xlsx"' },
    }),
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe("multi-currency-cashbook.xlsx");
  await expect(page.getByText(/^Your download has started/)).toBeVisible();
  await expect(page.getByText(/^4 downloads left/)).toBeVisible();
});

test("a preview shows the page of a draft with its buttons off", async ({ page }) => {
  await page.goto(`/hub/preview/${link("preview")}`);
  await expect(page.getByRole("heading", { level: 1, name: "A draft tool" })).toBeVisible();
  await expect(page.getByText(/Only people with this link/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download free for Excel" })).toBeDisabled();
  await expect(page.locator('a[href*="/hub/download/"]')).toHaveCount(0);
});

test("the sheets of a file open one at a time", async ({ page }) => {
  await page.goto("/hub/tuition-tracker");
  await page.waitForLoadState("networkidle");
  const sheets = page.getByRole("group", { name: "Sheets" });
  await expect(page.getByRole("region", { name: "Balances" })).toBeVisible();
  await sheets.getByRole("button", { name: "Payments" }).click();
  await expect(page.getByRole("region", { name: "Payments" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Balances" })).toBeHidden();
  await expect(sheets.getByRole("button", { name: "Payments" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a guide has a list of contents, real tables and a link to its file", async ({ page }) => {
  test.setTimeout(200_000);
  const path = "/hub/tuition-collection";
  await openWithFiles(page, path, "Get the tuition tracker");
  await expect(page).toHaveTitle(/How schools can improve tuition collection/);

  const contents = page.getByRole("navigation", { name: "In this guide" });
  for (const item of await contents.getByRole("link").all()) {
    const target = (await item.getAttribute("href")) ?? "";
    await expect(page.locator(`h2${target}`)).toHaveText((await item.textContent()) ?? "");
  }
  // Smooth scrolling needs a moment to notice a scroll. A person cannot press sooner, but
  // Playwright scrolls to the link and presses it in the same instant.
  const item = contents.getByRole("link", { name: "Follow up on the same day every week" });
  await item.scrollIntoViewIfNeeded();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await item.click();
  const heading = page.getByRole("heading", { name: "Follow up on the same day every week" });
  // Just below the header, not merely somewhere on the screen.
  await expect
    .poll(() => heading.evaluate((h) => Math.round(h.getBoundingClientRect().top)))
    .toBe(112);

  const day = page.getByRole("table", { name: "One day of payments in USD" });
  await expect(day.getByRole("columnheader")).toHaveCount(4);
  await expect(day.getByRole("row", { name: "Mobile money 310 260 −50" })).toBeVisible();
  await expect(page.getByText("|", { exact: false })).toHaveCount(0);

  await page.getByRole("link", { name: "Get the tuition tracker" }).click();
  await expect(page).toHaveURL("/hub/tuition-tracker");
});

test("each guide names the people who wrote and checked it", async ({ page }) => {
  for (const slug of ["start-a-susu-business", "usd-and-lrd-cashbook", "tuition-collection"]) {
    await page.goto(`/hub/${slug}`);
    await expect(
      page.getByText("Written and checked by Foday M. Kabah and Emmanuel K. Sackie."),
    ).toBeVisible();
  }
});

test("the susu guide links to the Central Bank and to the free tracker, not to a handbook", async ({
  page,
}) => {
  await page.goto("/hub/start-a-susu-business");
  const bank = page.getByRole("article").getByRole("link", { name: "ask the Central Bank" });
  await expect(bank).toHaveAttribute("href", "https://www.cbl.org.lr/contact");
  await expect(page.getByText(/handbook/i)).toHaveCount(0);
});

test("Contact, Pricing and the Terms have their part for the hub", async ({ page }) => {
  await page.goto("/contact");
  await expect(page.getByRole("heading", { name: "When we answer" })).toBeVisible();
  await expect(page.getByText("Typically within 1 hour, day and night")).toHaveCount(2);
  await expect(page.getByText("Monday to Saturday, 9:00 to 18:00, Monrovia time")).toBeVisible();

  await page.goto("/pricing");
  await expect(page.getByText("USD bank transfer or cash")).toBeVisible();
  await page.getByRole("link", { name: "Compare the plans" }).click();
  await expect(page).toHaveURL("/hub/plan-cost");

  // The address in the workbooks.
  await page.goto("/terms#files");
  await expect(page).toHaveURL("/legal/terms#files");
  const files = page.getByRole("heading", { name: "Files from the Business Hub" });
  await expect(files).toBeInViewport();
  await expect(page.locator("#files")).toContainText("within 7 days of getting your link");

  await page.goto("/hub/multi-currency-cashbook");
  await expect(page.getByRole("link", { name: "What you may do with this file" })).toHaveAttribute(
    "href",
    "/legal/terms#files",
  );
});
