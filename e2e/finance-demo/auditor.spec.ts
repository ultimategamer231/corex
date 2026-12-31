// An outside accountant reads everything and changes nothing (FIN-44): this opens every page they
// can reach from their menu, and looks for anything that writes.
import { expect, test } from "@playwright/test";
import { demoLogin } from "../demo";
import { open } from "../finance/helpers";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";

const logInAs = demoLogin({
  demo: "finance",
  home: /^(Good |The books)/,
} as const);

/** "/bills/3f2…?page=2" is the same kind of page as "/bills/9ab…". */
const kindOf = (path: string) =>
  path
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id")
    .replace(/\d{4}-\d{2}(-\d{2})?/g, "day")
    .replace(/page=\d+/, "page")
    .replace(/&?at=[^&]+/, "");

test("an auditor reaches the whole books and finds nothing to change", async ({ page }) => {
  test.setTimeout(420_000);
  await logInAs(page, "Auditor");
  const seen = new Set<string>();
  const wrong: string[] = [];
  const queue: [path: string, from: string][] = [["/", "menu"]];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [path, from] = next;
    const answer = await page.goto(path, { waitUntil: "load" });
    if (!answer?.ok()) {
      wrong.push(`${from} links to ${path}, which answers ${answer?.status()}`);
      continue;
    }
    const { links, forms, buttons } = await page.locator("body").evaluate((body) => ({
      links: [...body.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.href),
      forms: [...body.querySelectorAll<HTMLFormElement>("main form")]
        .filter((f) => f.method !== "get")
        .map((f) => f.getAttribute("aria-label") ?? f.textContent),
      buttons: [...body.querySelectorAll<HTMLButtonElement>("main button")].map((b) =>
        (b.getAttribute("aria-label") ?? b.textContent).trim(),
      ),
    }));
    if (forms.length) wrong.push(`${path} has a form: ${forms.join(", ")}`);
    const odd = buttons.filter(
      (b) => !/^(Excel|Previous|Next|Show|Copy|Print|Look closer)/.test(b),
    );
    if (odd.length) wrong.push(`${path} has a button: ${odd.join(", ")}`);
    for (const href of links) {
      const url = new URL(href);
      if (url.origin !== new URL(page.url()).origin) continue;
      // Files are looked at by themselves.
      if (/\/(pdf|export|template)$/.test(url.pathname) || url.pathname.startsWith("/d/")) continue;
      const to = url.pathname + url.search;
      if (seen.has(kindOf(to))) continue;
      seen.add(kindOf(to));
      queue.push([to, path]);
    }
  }
  expect(wrong).toEqual([]);
  for (const reached of [
    "/journal/id",
    "/reports/balance",
    "/closing",
    "/history",
    "/payroll/runs/id",
    "/paying/id",
    "/transactions/waiting/id",
    "/budgets",
    "/costs/id",
    "/forecast",
    "/taxes/kept",
  ])
    expect([...seen]).toContain(reached);
  expect([...seen].filter((p) => /\/(new|edit|settings|attention|device)\b/.test(p))).toEqual([]);
  expect(seen.size).toBeGreaterThan(60);
});

test("an auditor cannot open what is for others", async ({ page }) => {
  await logInAs(page, "Auditor");
  for (const path of [
    "/settings",
    "/settings/people",
    "/attention",
    "/device",
    "/transactions/new",
    "/invoices/new",
    "/invoices/pay",
    "/invoices/reminders",
    "/bills/new",
    "/journal/new",
    "/payroll/employees",
    "/paying/new",
    "/costs/new",
    "/starting-balances",
    "/accounts/new",
  ])
    expect((await page.goto(path))?.status(), path).toBe(404);
});

test("the history shows an auditor who did what", async ({ page }) => {
  await logInAs(page, "Auditor");
  await open(page, "/history");
  const table = page.getByRole("region", { name: "Who did what" });
  await expect(table.getByRole("row")).toHaveCount(11);
  await page.getByLabel("About", { exact: true }).selectOption({ label: "Closing months" });
  await page.getByLabel("From", { exact: true }).fill("2020-01-01");
  await expect(table.getByText("Closed").first()).toBeVisible();
  await expect(table.getByText("Added")).toHaveCount(0);
  await open(page, "/history?area=contacts");
  await expect(table.getByText(/^Phone: 0777 100 100, now /)).toBeVisible();
});

for (const width of widths)
  test(`the auditor's pages fit at ${width}`, async ({ page }, testInfo) => {
    await logInAs(page, "Auditor");
    await setWidth(page, width);
    for (const path of ["/", "/history", "/payroll", "/accounts"]) {
      await open(page, path);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      await saveScreenshot(page, testInfo, `finance-auditor${path.replace("/", "-")}-${width}`);
    }
  });
