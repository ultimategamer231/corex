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
];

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
