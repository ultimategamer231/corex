// Money at the front desk: extras, both currencies, mobile money that is checked first, two
// people for a refund, and the papers.
import { expect, type Page, test } from "@playwright/test";
import { open, signInAs, switchTo, unique } from "./helpers";

/** A new guest for some hours in a Standard room; returns the address of the bill. */
async function guestWithBill(page: Page): Promise<{ name: string; bill: string }> {
  const name = `Money ${unique()}`;
  await open(page, "/walk-in");
  await page.getByText(/^Day use only/).click();
  await page.getByText("Room 103", { exact: true }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Check in now" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.getByRole("link", { name: "Open bill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Bill of ${name}` })).toBeVisible();
  return { name, bill: new URL(page.url()).pathname };
}

test("a bill from the first line to the refund", async ({ page }) => {
  await signInAs(page, "front-desk");
  await open(page, "/rooms");
  await page.getByRole("link", { name: /103/ }).first().click();
  await page.getByRole("button", { name: "It is clean" }).click();
  await expect(page.getByRole("button", { name: "Clean it again" })).toBeVisible();
  const { name, bill } = await guestWithBill(page);
  const row = (text: string | RegExp) => page.getByRole("row").filter({ hasText: text });
  await expect(row("Day use of room 103")).toContainText("US$20.00");

  await page.getByRole("button", { name: "Add to the bill" }).click();
  await page.getByLabel("From the list").selectOption({ label: "Laundry, US$5.00" });
  await page.getByLabel("How many").fill("2");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(row("2 x Laundry")).toContainText("US$10.00");

  // Liberian dollars at the rate of the day.
  await page.getByRole("link", { name: "Take a payment" }).click();
  await page.getByText("Liberian dollars", { exact: true }).click();
  await page.getByLabel("Amount in Liberian dollars").fill("1,900");
  await page.getByRole("button", { name: "Take L$1,900.00" }).click();
  await expect(page.getByText("L$1,900.00 received.")).toBeVisible();
  await expect(row("L$1,900.00")).toContainText("US$10.00, L$190 for US$1");

  // Mobile money does not count before somebody has seen it.
  const reference = `MP ${unique()}`;
  await page.getByRole("link", { name: "Take a payment" }).click();
  await page.getByText("Mobile money", { exact: true }).click();
  await page.getByLabel("Amount in US dollars").fill("20");
  await page.getByLabel("Number in the money message").fill(reference);
  await page.getByRole("button", { name: "Take US$20.00" }).click();
  await expect(row(reference)).toContainText("To check");
  const sum = page.getByRole("region", { name: "Together" });
  await expect(sum).toContainText("Left to payUS$20.00");
  await page.getByRole("button", { name: `It is there ${reference}` }).click();
  await expect(sum).toContainText("Left to payUS$0.00");

  // The papers open as PDF.
  for (const link of ["Print the bill", /^R-\d+$/]) {
    const href = await page.getByRole("link", { name: link }).first().getAttribute("href");
    const response = await page.request.get(href ?? "");
    expect(response.headers()["content-type"]).toBe("application/pdf");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }

  // A small discount at once, then the money goes back with a second person.
  await page.getByRole("button", { name: "Discount" }).click();
  await page.getByLabel("Amount in US dollars").fill("1");
  await page.getByLabel("Why?").fill("The fan was loud");
  await page.getByRole("button", { name: "Give the discount" }).click();
  await expect(row("Discount: The fan was loud")).toContainText("-US$1.00");
  await page.getByRole("button", { name: "Give money back" }).click();
  await page.getByLabel("Why?").fill("The fan was loud");
  await page.getByRole("button", { name: "Ask for it" }).click();
  await expect(page.getByRole("region", { name: "Asked" })).toContainText("Waiting");

  await switchTo(page, "manager");
  await open(page, "/refunds");
  await page.getByRole("button", { name: `Approve for ${name}` }).click();
  // The button changes its words at once; the answer is there when the line has moved.
  await expect(
    page.getByRole("listitem").filter({ hasText: name }).filter({ hasText: "Approved by" }),
  ).toBeVisible();
  await open(page, bill);
  await expect(row("Given back, cash")).toContainText("-US$1.00");
  await expect(sum).toContainText("Left to payUS$0.00");
});

test("only the office lets a guest leave with an open bill", async ({ page }) => {
  await signInAs(page, "manager");
  await open(page, "/today");
  await page.getByRole("link", { name: "Check out Daniel Weah" }).click();
  await page.getByLabel(/^Why\?/).fill("Pays when his salary comes");
  await page.getByLabel(/^Pays on/).fill("2099-01-01");
  const free = page.getByLabel("Why is the late check-out free?");
  if (await free.isVisible()) await free.fill("Regular guest");
  await page.getByRole("button", { name: /^Check out with US\$/ }).click();
  await expect(page.getByText("Checked out. The housekeeper has the room now.")).toBeVisible();
  await open(page, "/bills?show=open");
  await expect(
    page.getByRole("link", { name: "Daniel Weah" }).filter({ visible: true }),
  ).toBeVisible();
});

test("the housekeeper and the restaurant see no money", async ({ page }) => {
  for (const role of ["housekeeper", "restaurant"] as const) {
    await page.context().clearCookies();
    await signInAs(page, role);
    for (const path of ["/bills", "/refunds"])
      expect((await page.goto(path))?.status(), `${role} ${path}`).toBe(404);
  }
  await page.context().clearCookies();
  await signInAs(page, "front-desk");
  expect((await page.goto("/refunds"))?.status()).toBe(404);
});
