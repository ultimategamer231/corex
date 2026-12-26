import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";

const pages = [
  { path: "/", heading: "Make it on your phone. It stays on your phone." },
  { path: "/qr", heading: "Make a QR code" },
  { path: "/invoices", heading: "Make an invoice" },
  { path: "/invoices#receipt", heading: "Make a receipt" },
  { path: "/invoices#list", heading: "Your invoices and receipts" },
  { path: "/cv", heading: "Write your CV" },
  { path: "/pdf", heading: "What do you want to do with your PDF?" },
  { path: "/pdf/photos", heading: "Photos to PDF" },
  { path: "/pdf/order", heading: "Put pages in order" },
  { path: "/pdf/join", heading: "Join files" },
  { path: "/pdf/split", heading: "Split a file" },
  { path: "/pdf/pictures", heading: "PDF to pictures" },
  { path: "/account", heading: "Sign in" },
  { path: "/account#join", heading: "Make a free account" },
  { path: "/privacy", heading: "Privacy at Corex Tools" },
  { path: "/stop#00000000-0000-4000-8000-000000000000", heading: "Stop the news from Corex?" },
  { path: "/stop", heading: "This link does not work any more" },
  { path: "/~offline", heading: "This page needs internet" },
  { path: "/not-a-page", heading: "We do not have this page" },
];

for (const { path, heading } of pages)
  test(`${path} is easy to reach at every width (TOOL-08)`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
    }
  });

test("the menu and the window to clear everything are easy to reach (TOOL-08)", async ({
  page,
}) => {
  await setWidth(page, 360);
  await page.goto("/qr");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Corex Tools" })).toBeVisible();
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Close menu" }).click();
  await page.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});
