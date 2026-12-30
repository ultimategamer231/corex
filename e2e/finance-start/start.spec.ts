// A new client's first day: until the owner has answered six questions there are no books
// (docs/finance-plan.md, block F3). One test, because the books start only once.
import { expect, type Page, test } from "@playwright/test";
import { signInAs } from "../finance/helpers";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { SCHEMA } from "./helpers";

const title = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 15_000 });

test("the owner starts the books, and nobody gets in before", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const visitor = async () =>
    (await browser.newContext({ baseURL: testInfo.project.use.baseURL ?? "" })).newPage();

  const staff = await visitor();
  await signInAs(staff, "staff", { schema: SCHEMA, first: "The books are not started yet" });
  await staff.goto("/transactions/new?type=income");
  await expect(staff).toHaveURL(/\/start$/);
  await expect(staff.getByRole("form")).toHaveCount(0);

  const owner = await visitor();
  await signInAs(owner, "owner", { schema: SCHEMA, first: "Start your books" });
  for (const width of widths) {
    await setWidth(owner, width);
    await expectNoSeriousA11yViolations(owner);
    await expectNoHorizontalOverflow(owner);
    await expectTouchTargets(owner);
    if (width === 390 || width === 1440)
      await saveScreenshot(owner, testInfo, `finance-start-${width}`);
  }
  const begin = owner.getByRole("button", { name: "Start the books" });
  await begin.click();
  await expect(owner.getByText("Choose the kind of business")).toBeVisible();

  await owner
    .getByLabel("What kind of business is it?")
    .selectOption({ label: "Restaurant or food" });
  await owner.getByLabel("Country").selectOption({ label: "Kenya" });
  await owner.getByLabel("Time zone").selectOption("Africa/Nairobi");
  await owner.getByLabel("Main currency").selectOption("KES");
  await owner.getByLabel("First month of your business year").selectOption({ label: "July" });
  await begin.click();
  await title(owner, /^Good /);
  await expect(owner.getByText("Money you have now")).toBeVisible();
  await expect(owner.getByText("Nothing waits for you.")).toBeVisible();

  // The questions are answered: the page is gone, and everybody can start.
  await owner.goto("/start");
  await title(owner, /^Good /);
  await staff.goto("/");
  await title(staff, /^Good /);
});
