import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { codeFor, newAddress } from "./accounts";
import { fillInvoice, finish, item, press, rows, title, uniforms } from "./invoices";
import { keptForOffline, leaks, notAllowed, warmed, watchedBrowser } from "./network";
import { difference, openPdf } from "./pdf";
import { download, goodLogo, smallPhone } from "./qr";

const line = "Made with Corex Tools";
const flat = (text = "") => text.replace(/\s+/g, " ");

async function usable(page: Page) {
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
}
const everywhere = async (page: Page) => {
  for (const width of widths) {
    await setWidth(page, width);
    await usable(page);
  }
};

test.describe("on a phone", () => {
  test.use(smallPhone);

  test("an invoice, then with one tap its receipt (TOOL-05, TOOL-12, TOOL-13)", async ({
    page,
    browser,
  }) => {
    await fillInvoice(page);
    await expect(page.getByText("US$397.10")).toBeVisible();
    await page.getByLabel("Pay by (optional)").fill("2027-01-11");
    await page.getByLabel("Show the total in LRD too").check();
    await page.getByLabel("Liberian dollars for one US dollar").fill("185");
    await expect(page.getByText("That makes L$128,963.50.")).toBeVisible();
    await finish(page);
    const saved = await download(page);
    expect(saved.name).toBe("Invoice-0001-Riverside-Learning-Center.pdf");
    expect(saved.file.length).toBeLessThan(120_000);
    const [sheet, ...others] = await openPdf(browser, saved.file);
    expect(others).toEqual([]);
    expect([sheet?.width, sheet?.height]).toEqual([595, 842]);
    const text = flat(sheet?.text);
    for (const words of [
      "Golden Thread Tailoring",
      "Riverside Learning Center",
      "No. 0001",
      "11 January 2027",
      ...uniforms.map(([name]) => name),
      "718.00",
      "35.90",
      "US$697.10",
      "US$397.10",
      "L$128,963.50",
      line,
    ])
      expect(text).toContain(words);

    // What stands on the screen is what stands in the file (TOOL-05).
    await title(page, "Your invoice is saved");
    await page.goBack();
    await title(page, "Check your invoice");
    const canvas = page.locator("canvas").first();
    const shown = await canvas.evaluate(
      (c: HTMLCanvasElement) => c.toDataURL("image/png").split(",")[1] ?? "",
    );
    expect(
      await difference(browser, sheet?.picture ?? Buffer.alloc(0), Buffer.from(shown, "base64")),
    ).toBeLessThan(0.01);

    await press(page, "Make a receipt");
    await title(page, "Receipt for invoice 0001");
    await expect(page.getByLabel("Amount received (US$)")).toHaveValue("397.10");
    await expect(
      page.getByText("Three hundred ninety-seven US dollars and ten cents"),
    ).toBeVisible();
    await page.getByLabel("Amount received (US$)").fill("150");
    await expect(page.getByText("US$247.10")).toBeVisible();
    await press(page, "Mobile money");
    await page.getByLabel("Reference (optional)").fill("MM 4471 2093");
    await page.getByLabel("Received by").fill("Comfort Gaye");
    await finish(page, "receipt");
    const paid = await download(page);
    expect(paid.name).toBe("Receipt-0001-Riverside-Learning-Center.pdf");
    const receipt = flat((await openPdf(browser, paid.file))[0]?.text);
    for (const words of [
      "Receipt",
      "Invoice 0001",
      "US$150.00",
      "One hundred fifty US dollars",
      "Mobile money",
      "MM 4471 2093",
      "US$247.10",
      "Comfort Gaye",
    ])
      expect(receipt).toContain(words);

    // The next receipt of the same invoice asks for what is left.
    await page.getByRole("button", { name: /^See all/ }).click();
    await expect(rows(page)).toHaveCount(2);
    await press(page, "More for Invoice 0001");
    await press(page, "Make a receipt for it");
    await expect(page.getByLabel("Amount received (US$)")).toHaveValue("247.10");
    await expect(page.getByLabel("Receipt number")).toHaveValue("0002");
    // Another currency never takes the number over (TOOL-10).
    await press(page, "LRD");
    await expect(page.getByLabel("Amount received (L$)")).toHaveValue("");
    await press(page, "USD");
    await expect(page.getByLabel("Amount received (US$)")).toHaveValue("247.10");
  });

  test("two receipts on one page, and a picture (TOOL-06)", async ({ page, browser }) => {
    await page.goto("/invoices#receipt");
    await title(page, "Make a receipt");
    await page.getByLabel("Name", { exact: true }).fill("Palava Corner");
    await page.getByLabel("Amount received (US$)").fill("25");
    await page.getByLabel("Received from").fill("Joseph Mulbah");
    await page.getByLabel("For", { exact: true }).fill("Lunch for ten");
    await finish(page, "receipt");
    await press(page, "Two on a page");
    await expect(page.getByText("Cut along the line.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    const { file } = await download(page);
    const pages = await openPdf(browser, file);
    expect(pages).toHaveLength(1);
    const text = flat(pages[0]?.text);
    expect(text).toContain("Customer copy");
    expect(text).toContain("Shop copy");
    expect(text.split("Joseph Mulbah")).toHaveLength(3);
    await page.goBack();
    await press(page, "Picture");
    await expect(page.getByText(/^Picture, 1 page, /)).toBeVisible();
    const picture = await download(page);
    expect(picture.name).toBe("Receipt-0001-Joseph-Mulbah.png");
    expect(picture.file.subarray(1, 4).toString()).toBe("PNG");
    expect(picture.file.length).toBeLessThan(900_000);
  });

  test("every fault stands at its box, with the way out (TOOL-07)", async ({ page }) => {
    await page.goto("/invoices");
    const preview = () => press(page, "Preview");
    await expect(page.getByRole("button", { name: "Preview" })).toBeEnabled();
    await preview();
    await expect(page.getByText("Type the name of your business.")).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true }).first()).toBeFocused();
    await page.keyboard.type("Palava Corner");
    await preview();
    await expect(page.getByText("Add at least one item, with a name and a price.")).toBeVisible();
    await expect(page.getByLabel("Item 1", { exact: true })).toBeFocused();
    await item(page, 0, ["Rice", "2", "12,50"]);
    await expect(page.getByText("Type an amount, such as 12.50 or 1,250.")).toBeVisible();
    // The fault is in a closed item: it opens and gets the cursor.
    await press(page, "Add an item");
    await item(page, 1, ["Fish", "1", "3"]);
    await expect(page.getByText("Tap to put this right")).toBeVisible();
    await preview();
    await expect(page.getByLabel("Price (US$)")).toBeFocused();
    await expect(page.getByLabel("Price (US$)")).toHaveValue("12,50");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("12.50");
    // A closed extra opens when its number is wrong.
    await page.getByRole("button", { name: /^Discount/ }).click();
    await page.getByLabel("Discount (%)").fill("200");
    await preview();
    await expect(
      page.getByText("The discount is more than the items cost. Type a smaller one."),
    ).toBeVisible();
    await page.getByLabel("Discount (%)").fill("10");
    await finish(page);
    await expect(page.getByText("Invoice-0001.pdf")).toBeVisible();
  });

  test("a box stays while somebody corrects it (TOOL-07)", async ({ page }) => {
    const again = async () => {
      await page.reload();
      await page.getByRole("button", { name: "Change", exact: true }).click();
    };
    await page.goto("/invoices");
    await page.getByLabel("Name", { exact: true }).first().fill("Palava Corner");
    await press(page, "Email");
    await page.getByLabel("Email").fill("a@b.example");
    await item(page, 0, ["Rice", "1", "20"]);
    await page.getByRole("button", { name: /^Discount/ }).click();
    await press(page, "Amount");
    await page.getByLabel("Discount (US$)").fill("30");
    await page.waitForTimeout(600);
    await again();
    // Emptied to type another one: the box is still there, with the cursor in it.
    await page.getByLabel("Email").fill("");
    await expect(page.getByLabel("Email")).toBeFocused();
    await press(page, "Preview");
    await expect(page.getByLabel("Discount (US$)")).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(".50");
    await expect(page.getByLabel("Discount (US$)")).toHaveValue("3.50");
  });

  test("every text changes with a tap, titles too, and stays for the next one (TOOL-18)", async ({
    page,
    browser,
  }) => {
    await fillInvoice(page);
    await finish(page);
    await page.getByText("Texts on the invoice").click();
    const list = page.getByRole("list").filter({ hasText: "Title “Quantity”" });
    const open = (label: string) =>
      list.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    const box = page.getByRole("dialog").getByRole("textbox");
    const change = async (label: string, to: string) => {
      await open(label);
      await box.fill(to);
      await press(page, "Done");
      await expect(page.getByRole("dialog")).toBeHidden();
    };
    await change("Title “Quantity”", "Hours");
    await change("Title “Invoice”", "Quotation");
    await change("Customer", "Bright Harbor Trading");
    await open("Title “Price”");
    await box.fill("Rate");
    await expect(page.getByText(/It was “Price”/)).toBeVisible();
    await press(page, "Put back");
    await expect(box).toHaveValue("Price");
    await press(page, "Done");
    // A wrong number says so there, and nothing wrong is handed out.
    await open("Price of item 1");
    await box.fill("many");
    await expect(
      page.getByRole("dialog").getByText("Type an amount, such as 12.50 or 1,250."),
    ).toBeVisible();
    await press(page, "Done");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeHidden();
    await press(page, "Put it right");
    await box.fill("10");
    await press(page, "Done");

    // A tap on the page itself.
    const paper = page.getByRole("button", { name: /Tap a text to change it/ });
    const place = await paper.boundingBox();
    if (!place) throw new Error("no page");
    await paper.click({ position: { x: place.width * 0.12, y: place.height * 0.175 } });
    await expect(page.getByRole("dialog")).toBeVisible();
    await press(page, "Done");

    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    const { name, file } = await download(page);
    expect(name).toBe("Quotation-0001-Bright-Harbor-Trading.pdf");
    const text = flat((await openPdf(browser, file))[0]?.text);
    for (const words of ["Quotation", "Hours", "Price", "Bright Harbor Trading", "618.00"])
      expect(text).toContain(words);
    expect(text).not.toContain("Quantity");

    await press(page, /^Make a new invoice/);
    await title(page, "Make an invoice");
    await expect(page.getByLabel("Number")).toHaveValue("0002");
    await item(page, 0, ["Sewing", "3", "9"]);
    await finish(page);
    await expect(page.getByText("Quotation-0002.pdf")).toBeVisible();
  });

  test("the list: search, open, copy, delete, and the work on the front page", async ({ page }) => {
    await page.goto("/invoices");
    await page.getByLabel("Name", { exact: true }).first().fill("Palava Corner");
    for (const [i, customer] of [
      "Grace Beauty Salon",
      "Joseph Mulbah",
      "Élodie Gaye",
      "Riverside",
    ].entries()) {
      if (i > 0) {
        await page.goto("/invoices#list");
        await press(page, "New invoice");
        await expect(page.getByLabel("Number")).toHaveValue(`000${i + 1}`);
      }
      await page.getByLabel("Name", { exact: true }).last().fill(customer);
      await item(page, 0, ["Meals", "2", `${i + 1}`]);
      await finish(page);
    }
    // Somebody who has documents starts at the list.
    await page.goto("/");
    await page.getByRole("link", { name: /Your invoices and receipts 4 saved/ }).click();
    await title(page, "Your invoices and receipts");
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).first()).toContainText("Invoice 0004");
    await page.getByLabel("Search").fill("elodie 3");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText("US$6.00");
    await page.getByLabel("Search").fill("nobody");
    await expect(page.getByText(/Nothing found for “nobody”/)).toBeVisible();
    await page.getByLabel("Search").fill("joseph");
    await rows(page).getByRole("button").first().click();
    await title(page, "Check your invoice");
    await expect(page.getByText("Invoice-0002-Joseph-Mulbah.pdf")).toBeVisible();
    // A change on the finished page changes the saved one, and makes no second one.
    await press(page, "Change the invoice");
    await page.getByLabel("Name", { exact: true }).last().fill("Joseph K. Mulbah");
    await finish(page);
    await page.goto("/invoices");
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).filter({ hasText: "Joseph K. Mulbah" })).toHaveCount(1);

    await press(page, "More for Invoice 0002");
    await press(page, "Copy it to a new invoice");
    await expect(page.getByLabel("Number")).toHaveValue("0005");
    await expect(page.getByLabel("Name", { exact: true }).last()).toHaveValue("Joseph K. Mulbah");
    // Not finished yet: the front page and the list lead back to it.
    await page.goto("/");
    await page.getByRole("link", { name: /Invoice 0005 Joseph K. Mulbah/ }).click();
    await expect(page.getByLabel("Number")).toHaveValue("0005");
    await press(page, "Your invoices and receipts");
    await expect(page.getByRole("button", { name: /Go on with your invoice/ })).toBeVisible();
    await press(page, "More for Invoice 0001");
    await press(page, "Delete it");
    await expect(page.getByText(/It is deleted from this phone for good/)).toBeVisible();
    await press(page, "Delete it");
    await expect(rows(page)).toHaveCount(3);
    await page.reload();
    await expect(rows(page)).toHaveCount(3);
  });

  test("going back and forth makes no receipt that nobody finished, and loses no change", async ({
    page,
  }) => {
    await fillInvoice(page);
    await finish(page);
    await press(page, "Make a receipt");
    await page.goBack();
    await title(page, "Check your invoice");
    await press(page, "Make a receipt");
    await expect(page.getByLabel("Amount received (US$)")).toHaveValue("397.10");
    await expect(page.getByLabel("Receipt number")).toHaveValue("0001");
    await press(page, "Your invoices and receipts");
    await expect(rows(page)).toHaveCount(1);
    await rows(page).getByRole("button").first().click();
    await press(page, "Change the invoice");
    await page.getByLabel("Name", { exact: true }).fill("Bright Harbor Trading");
    await press(page, "Your invoices and receipts");
    // A tap on the row, and not on "Go on", still finds what was typed.
    await rows(page).getByRole("button").first().click();
    await expect(page.getByText("Invoice-0001-Bright-Harbor-Trading.pdf")).toBeVisible();
    // "Clear everything" on the finished page: the page does not save its invoice again.
    await press(page, "Clear everything");
    await page.getByRole("dialog").getByRole("button", { name: "Clear everything" }).click();
    await title(page, "Make an invoice");
    await page.waitForTimeout(500);
    await page.goto("/invoices#list");
    await title(page, "Your invoices and receipts");
    await expect(rows(page)).toHaveCount(0);
  });

  test("a number that is used twice is noticed", async ({ page }) => {
    await fillInvoice(page);
    await finish(page);
    await page.goto("/invoices#list");
    await press(page, "New invoice");
    await expect(page.getByLabel("Number")).toHaveValue("0002");
    await page.getByLabel("Number").fill("0001");
    await expect(page.getByText("You have an invoice with this number already.")).toBeVisible();
  });

  test("the backup brings everything to another phone (TOOL-21)", async ({
    page,
    browser,
    baseURL,
  }) => {
    await fillInvoice(page);
    await finish(page);
    await page.goto("/invoices#list");
    await expect(page.getByText("No backup yet. 1 document is only here.")).toBeVisible();
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      press(page, "Save a backup"),
    ]);
    expect(saved.suggestedFilename()).toMatch(/^Corex-Tools-backup-\d{4}-\d\d-\d\d\.txt$/);
    const path = await saved.path();
    await expect(page.getByText(/^Last backup: .*Nothing is new since then\.$/)).toBeVisible();

    const other = await browser.newContext({ ...smallPhone, baseURL });
    const second = await other.newPage();
    await second.goto("/invoices#list");
    await title(second, "Your invoices and receipts");
    await second
      .locator('input[type="file"]')
      .setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(second.getByText(/This file is not a Corex Tools backup/)).toBeVisible();
    await second.locator('input[type="file"]').setInputFiles(path);
    await expect(second.getByText("1 document is back.")).toBeVisible();
    await expect(rows(second)).toContainText("US$697.10");
    // The same file again doubles nothing.
    await second.locator('input[type="file"]').setInputFiles(path);
    await expect(second.getByText("Everything in this file is here already.")).toBeVisible();
    await expect(rows(second)).toHaveCount(1);
    // The business came along, and the numbers count on.
    await press(second, "New invoice");
    await expect(second.getByText("Golden Thread Tailoring")).toBeVisible();
    await expect(second.getByLabel("Number")).toHaveValue("0002");
    await other.close();

    // "Clear everything" offers the backup first.
    await press(page, "Clear everything");
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Invoices and receipts", { exact: true })).toBeVisible();
    await Promise.all([page.waitForEvent("download"), press(page, "Save a backup first")]);
    await expect(sheet.getByText(/The backup is in your Downloads/)).toBeVisible();
    await sheet.getByRole("button", { name: "Clear everything" }).click();
    await expect(sheet).toBeHidden();
    await page.goto("/invoices");
    await title(page, "Make an invoice");
    await expect(page.getByLabel("Name", { exact: true }).first()).toHaveValue("");
    await page.getByLabel("Name", { exact: true }).first().pressSequentially("New");
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    await expect(page.getByLabel("Number")).toHaveValue("0001");
  });

  test("work is there again after closing, and all of it works without internet (TOOL-03, TOOL-04)", async ({
    page,
    browser,
  }) => {
    await page.goto("/invoices");
    await keptForOffline(page, "/invoices");
    await warmed(page);
    await page.context().setOffline(true);
    await fillInvoice(page, { customer: "Kpɛlɛ Ŋaŋa" });
    await item(page, 2, ["Kɔfɛ 🎂", "1", "3"]);
    await page.reload();
    await expect(page.getByRole("button", { name: "Change", exact: true })).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Kpɛlɛ Ŋaŋa");
    await finish(page);
    await press(page, "Choose a look");
    await press(page, "Show 4 more looks");
    for (const look of ["Letterhead", "Elegant"]) {
      await press(page, look);
      await expect(page.getByRole("button", { name: look })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    await press(page, "Grid");
    await press(page, "Use this look");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    const [sheet] = await openPdf(browser, (await download(page)).file);
    expect(flat(sheet?.text)).toContain("Kpɛlɛ Ŋaŋa");
    expect(flat(sheet?.text)).toContain("Kɔfɛ");
    await press(page, /^Make a receipt/);
    await finish(page, "receipt");
    await press(page, /Clear everything/);
    await Promise.all([page.waitForEvent("download"), press(page, "Save a backup first")]);
  });

  test("a color that is too light is made darker, and the page says so (TOOL-23)", async ({
    page,
  }) => {
    await fillInvoice(page);
    await finish(page);
    const words = page.getByText("This color is too light to read, so we print it darker.");
    await expect(words).toBeHidden();
    await page.getByLabel("Own color").fill("#ffe680");
    await expect(words).toBeVisible();
    await press(page, "Teal");
    await expect(words).toBeHidden();
  });

  test("nothing of it leaves the phone, and the account changes only the line (TOOL-01, TOOL-22)", async ({
    browser,
    baseURL,
    request,
  }) => {
    test.slow();
    const watch = await watchedBrowser(browser, { baseURL, ...smallPhone, acceptDownloads: true });
    await watch.context.setExtraHTTPHeaders({ "x-forwarded-for": `home-invoice-${Date.now()}` });
    const page = await watch.context.newPage();
    await fillInvoice(page, { customer: "SecretZebraCustomer" });
    await press(page, "Change");
    await page.locator('input[type="file"]').setInputFiles(goodLogo);
    await expect(page.getByText("logo.svg")).toBeVisible();
    await press(page, "Notes");
    await page.getByLabel("Notes (optional)").fill("OkapiNotes stay here");
    await finish(page);
    const before = await openPdf(browser, (await download(page)).file);
    expect(before[0]?.text).toContain(line);
    await page.goBack();
    await press(page, "Download without watermark");
    const email = newAddress("invoice");
    await page.getByLabel("Your name").fill("Mary Kollie");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(request, email));
    await press(page, "Continue");
    await expect(page.getByText("Welcome, Mary. The line is gone.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    const after = await openPdf(browser, (await download(page)).file);
    expect(after[0]?.text).not.toContain(line);
    expect(after[0]?.text).toContain("SecretZebraCustomer");
    await press(page, /^See all/);
    await Promise.all([page.waitForEvent("download"), press(page, "Save a backup")]);
    await page.waitForTimeout(300);
    expect(leaks(watch.sent, ["SecretZebra", "OkapiNotes", "Golden Thread", "697.10"])).toEqual([]);
    expect(notAllowed(watch.sent, { account: true })).toEqual([]);
    await watch.close();
  });

  test("the bar with the total follows quickly on a slow phone (TOOL-02)", async ({ page }) => {
    await fillInvoice(page);
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const box = page.getByLabel("Delivery (US$)");
    await box.focus();
    const started = Date.now();
    await box.press("End");
    await box.pressSequentially("0");
    await expect(page.getByText("US$532.10")).toBeVisible();
    const took = Date.now() - started;
    process.stdout.write(`total after ${took} ms\n`);
    expect(took).toBeLessThan(1500);
  });
});

test("on a computer the page stands next to the form", async ({ page }) => {
  await setWidth(page, 1440);
  await fillInvoice(page);
  await expect(page.getByRole("img", { name: "Your invoice" })).toBeVisible();
  await press(page, "Choose a look");
  await press(page, "Bold");
  await press(page, "Use this look");
  await title(page, "Check your invoice");
  await press(page, "Change the invoice");
  await press(page, `Remove ${uniforms[1]?.[0] ?? ""}`);
  await expect(page.getByLabel("Item 2", { exact: true })).toHaveValue(uniforms[2]?.[0] ?? "");
  await finish(page);
});

test("the invoice screens are easy to reach at every width (TOOL-08)", async ({ page }) => {
  test.slow();
  await setWidth(page, 1440);
  await fillInvoice(page);
  await press(page, "Tax");
  await press(page, "Your own line");
  await everywhere(page);
  await finish(page);
  await page.getByText("Texts on the invoice").click();
  await everywhere(page);
  await press(page, "Choose a look");
  await press(page, "Show 4 more looks");
  await press(page, "Show 4 more tables");
  await everywhere(page);
  await press(page, "Use this look");
  await press(page, "Make a receipt");
  await everywhere(page);
  await finish(page, "receipt");
  await everywhere(page);
  await press(page, "Download");
  await title(page, "Your receipt is saved");
  await everywhere(page);
  await page.getByRole("button", { name: /^See all/ }).click();
  await everywhere(page);
  await press(page, "More for Invoice 0001");
  await usable(page);
});
