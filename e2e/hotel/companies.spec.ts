// Company accounts: agreed prices, who may stay, what the company pays, and one invoice for
// each month with one payment for all of them.
import { expect, type Page, test } from "@playwright/test";
import { look, lookAtForms, open, signInAs, switchTo, unique } from "./helpers";

const WATER = "Rivercess Water Project";
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const region = (page: Page, name: string) => page.getByRole("region", { name });
async function openCompany(page: Page, name = WATER) {
  await open(page, "/companies");
  await page.getByRole("link", { name }).filter({ visible: true }).first().click();
  await expect(h1(page, name)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("a new account, its people, its prices and a first booking", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "manager");
  await open(page, "/companies");
  const name = `Mission ${unique()}`;
  await page.getByRole("button", { name: "New company" }).click();
  await page.getByRole("textbox", { name: /^Name of the company/ }).fill(name);
  await page.getByLabel("Who to talk to").fill("Martha Flomo");
  await page.getByRole("button", { name: "Open the account" }).click();
  await expect(h1(page, name)).toBeVisible();
  // The Owner agrees prices; everything else is for the office.
  await expect(page.getByRole("button", { name: "Agree a price" })).toHaveCount(0);

  await page.getByRole("button", { name: "Change what the company pays" }).click();
  await page.getByLabel(/^The room/).check();
  await page.getByLabel("Meals and drinks in the restaurant").check();
  await page.getByLabel("For one guest on one day at most").fill("20");
  await page.getByLabel("Beer and wine").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(region(page, "The company pays")).toContainText("Up to US$20.00 a day");
  await expect(region(page, "The company pays")).toContainText("Beer and wineGuest pays");

  const guest = `Grace ${unique()}`;
  await page.getByRole("button", { name: "Add a person" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(guest);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(region(page, "Who may stay")).toContainText(guest);

  await switchTo(page, "admin");
  await openCompany(page, name);
  await page.getByRole("button", { name: "Agree a price" }).click();
  await page.getByRole("combobox", { name: /^Room type/ }).selectOption({ label: "Family" });
  await page.getByLabel("Price for one night").fill("70");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(region(page, "Agreed prices")).toContainText("US$70.00");

  // The front desk books for it: only people on the list, for the agreed price.
  await switchTo(page, "front-desk");
  await open(page, "/bookings/new");
  await page.getByLabel("Who pays?").selectOption({ label: name });
  await expect(
    page.getByText(`${name} pays the room and meals up to US$20.00 a day`),
  ).toBeVisible();
  await page.getByRole("combobox", { name: /^Who comes/ }).selectOption({ label: guest });
  await expect(page.getByText(/US\$70\.00/).first()).toBeVisible();
  await look(page, testInfo, "booking-for-company");
  await openCompany(page, name);
  for (const button of [/^Change/, /^Remove/, "Add a person", "Close the account"])
    await expect(page.getByRole("button", { name: button })).toHaveCount(0);

  // Nobody of it is here and nothing is open: the account can be closed again.
  await switchTo(page, "manager");
  await openCompany(page, name);
  await page.getByRole("button", { name: "Close the account" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close the account" }).click();
  await expect(h1(page, "Companies")).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("a month is sent and one payment is for all", async ({ page }, testInfo) => {
  test.slow();
  await signInAs(page, "manager");
  await openCompany(page);
  await look(page, testInfo, "company");
  await lookAtForms(page, testInfo, [
    "Add a person",
    "Change what the company pays",
    "Change the company",
    "Close the account",
  ]);
  const invoices = region(page, "Invoices");
  await expect(invoices.getByText("Still counting").first()).toBeAttached();
  // The month before is over: it goes to the company, and the days to pay start.
  const row = invoices.getByRole("row").filter({ hasText: "Ready to send" });
  await expect(row).toContainText("US$185.00");
  const month = (await row.getByRole("link").textContent()) ?? "";
  await row.getByRole("link").click();
  await expect(h1(page, `Invoice of ${month}`)).toBeVisible();
  await expect(page.getByRole("cell", { name: /Joseph Gaye/ }).first()).toBeVisible();
  await look(page, testInfo, "invoice");
  await page.getByRole("button", { name: "It is sent" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "It is sent" }).click();
  await expect(page.getByText(/The company pays until/)).toBeVisible();
  // Nothing new goes on it now.
  await expect(page.getByRole("button", { name: "Add to the bill" })).toHaveCount(0);
  const paper = await page.getByRole("link", { name: "Print the invoice" }).getAttribute("href");
  const invoice = await page.request.get(paper ?? "");
  expect(invoice.headers()["content-type"]).toBe("application/pdf");

  // The front desk takes the money, for this month and ahead for the next.
  await switchTo(page, "front-desk");
  await openCompany(page);
  await expect(region(page, "Invoices").getByText(/^Due /).first()).toBeAttached();
  await page.getByRole("link", { name: "Take a payment" }).click();
  await page.getByText("Bank", { exact: true }).click();
  await page.getByLabel("Amount in US dollars").fill("200");
  await page.getByLabel("Number of the transfer").fill(`Transfer ${unique()}`);
  await look(page, testInfo, "company-payment");
  await page.getByRole("button", { name: "Take US$200.00" }).click();
  await expect(page.getByText(/^US\$200.00 written down/)).toBeVisible();
  const receipt = await page.getByRole("link", { name: /^Print receipt/ }).getAttribute("href");
  expect((await page.request.get(receipt ?? "")).headers()["content-type"]).toBe("application/pdf");
  const statement = await page.getByRole("link", { name: "Statement" }).getAttribute("href");
  expect((await page.request.get(statement ?? "")).headers()["content-type"]).toBe(
    "application/pdf",
  );

  // It counts when somebody has seen it, whole and in one go.
  await switchTo(page, "manager");
  await open(page, "/bills");
  const check = page.getByRole("listitem").filter({ hasText: "US$200.00 from" });
  await expect(check).toHaveCount(1);
  await check.getByRole("button", { name: /^It is there/ }).click();
  await expect(check).toHaveCount(0);
  await openCompany(page);
  await expect(
    region(page, "Invoices").getByRole("row").filter({ hasText: month }).getByText("Paid").first(),
  ).toBeAttached();
});

test("the bill of a company guest has only what the guest pays", async ({ page }, testInfo) => {
  await signInAs(page, "front-desk");
  await openCompany(page);
  await region(page, "Guests of this company").getByRole("link", { name: "Naomi Reeves" }).click();
  await expect(h1(page, "Naomi Reeves")).toBeVisible();
  const payer = region(page, "Who pays");
  await expect(payer).toContainText(
    `${WATER} pays the room, meals up to US$20.00 a day and laundry`,
  );
  await payer.getByText(/^On the invoice: US\$/).click();
  await expect(payer.getByRole("link", { name: "Night in room 204" }).first()).toBeVisible();
  await look(page, testInfo, "booking-of-company");
  await lookAtForms(page, testInfo, ["Change who pays"]);

  // A dinner of US$33: twenty for the company, the rest and the beer for the guest.
  await switchTo(page, "restaurant");
  const add = async (part: string, dish: string) => {
    await page.getByRole("button", { name: part, exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${dish}`) }).click();
  };
  await add("Mains", "Grilled snapper and plantain");
  await add("Mains", "Pepper chicken");
  await add("Beer and wine", "Club beer");
  await page.getByLabel("Table").fill(`Table ${unique()}`);
  await page.getByText("On a room", { exact: true }).click();
  await page.getByRole("combobox", { name: /^Room/ }).selectOption({ label: "204, Reeves" });
  await page.getByRole("button", { name: "Put US$33.00 on room 204" }).click();
  await expect(page.getByText("It is on the bill of room 204.")).toBeVisible();
  await switchTo(page, "front-desk");
  await open(page, "/bills");
  await page.getByRole("link", { name: "Naomi Reeves" }).click();
  // Which of the two dishes is split is by chance: both were ordered in the same moment.
  await expect(page.getByRole("cell", { name: /^(Pepper|Grilled).*, the rest/ })).toBeVisible();
  await expect(region(page, "Together")).toContainText("Left to payUS$13.00");
  await expect(page.getByRole("cell", { name: /Night in room/ })).toHaveCount(0);
});

test("companies are for the front desk and the office", async ({ page }) => {
  await signInAs(page, "front-desk");
  await openCompany(page);
  const path = new URL(page.url()).pathname;
  for (const role of ["housekeeper", "restaurant"] as const) {
    await switchTo(page, role);
    for (const p of ["/companies", path, `${path}/pay`, `${path}/statement`])
      expect((await page.request.get(p)).status(), `${role} ${p}`).toBe(404);
  }
});
