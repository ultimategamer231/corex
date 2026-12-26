import { expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { keptForOffline, warmed } from "./network";
import { difference, openPdf } from "./pdf";
import { download, goodLogo, next, readCode, smallPhone, views } from "./qr";

const looks = [
  "Framed",
  "Clean",
  "Bold color",
  "Your photo",
  "Three steps",
  "Half and half",
  "Side stripe",
  "Big words",
];
const chat = "https://wa.me/231770000123";

async function chatPoster(page: Page) {
  await page.goto("/qr");
  await page.getByRole("button", { name: "WhatsApp", exact: true }).click();
  await page.getByLabel("WhatsApp number").fill("0770 000 123");
  await page.getByRole("button", { name: /^Color and logo/ }).click();
  await page.locator('input[type="file"]').setInputFiles(goodLogo);
  await expect(page.getByText(/^Covers \d+% of the code/)).toBeVisible();
  await next(page, "A4 poster");
}

const editor = (page: Page) => page.getByRole("dialog", { name: "Change this text" });
const put = async (page: Page, label: string, words: string) => {
  await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
  await editor(page).getByLabel(label).fill(words);
  await editor(page).getByRole("button", { name: "Done" }).click();
  await expect(editor(page)).toBeHidden();
};

test.describe("on a small phone", () => {
  test.use(smallPhone);

  for (const look of looks)
    test(`${look}: poster and cards scan from the downloaded PDF (TOOL-11, TOOL-05)`, async ({
      page,
      browser,
    }) => {
      await chatPoster(page);
      await page.getByRole("button", { name: "Add the name of your business" }).click();
      await editor(page).getByLabel("Name of your business").fill("Palava Corner");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Choose a look" }).click();
      await page.getByRole("button", { name: look, exact: true }).click();
      await page.getByRole("button", { name: "Use this look" }).click();

      for (const [form, end] of [
        ["A4 poster", "poster"],
        ["Table cards", "table-cards"],
      ] as const) {
        await page.getByRole("button", { name: form, exact: true }).click();
        const shown = page.locator("canvas").first();
        await expect(page.getByText(`Palava-Corner-${end}.pdf`)).toBeVisible();
        await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
        const preview = await shown.evaluate((c: HTMLCanvasElement) => c.toDataURL("image/png"));
        const { name, file } = await download(page);
        expect(name).toBe(`Palava-Corner-${end}.pdf`);
        expect(file.length).toBeLessThan(400_000);
        const pages = await openPdf(browser, file);
        expect(pages).toHaveLength(1);
        const [sheet] = pages;
        if (!sheet) return;
        expect([sheet.width, sheet.height]).toEqual([595, 842]);
        const count = form === "A4 poster" ? 1 : 4;
        expect(sheet.text.match(/Made with Corex Tools, tools\.corexlr\.com/g)).toHaveLength(count);
        expect(sheet.text.match(/Palava Corner/g)).toHaveLength(count);
        // What was seen is what was saved (TOOL-05).
        const seen = Buffer.from(preview.split(",")[1] ?? "", "base64");
        expect(await difference(browser, seen, sheet.picture)).toBeLessThan(0.01);
        for (const [how, view] of Object.entries(views))
          expect(
            await readCode(page, sheet.picture, "image/png", {
              ...view,
              card: count === 4,
              // The whole page is in the picture, so it is looked at a little closer.
              width: view.width * 1.6,
            }),
            how,
          ).toBe(chat);
        await page.goBack();
      }
    });

  test("every text changes with a tap, and goes back (TOOL-18)", async ({ page, browser }) => {
    await chatPoster(page);
    const canvas = page.locator("canvas").first();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    // The title of the look "Framed", a quarter from the top.
    const box = await canvas.boundingBox();
    if (!box) throw new Error("no poster");
    await canvas.click({ position: { x: box.width / 2, y: box.height * 0.22 } });
    const field = editor(page).getByLabel("Title");
    await expect(field).toHaveValue("Scan to chat with us");
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await field.fill("Order your lunch here");
    await expect(editor(page).getByText("It was “Scan to chat with us”.")).toBeVisible();
    await editor(page).getByRole("button", { name: "Done" }).click();
    await page.getByText("Texts on the poster").click();
    await put(page, "How to scan", "Lunch from 11 to 3");
    await put(page, "Number or address", "");
    let { file } = await download(page);
    let text = (await openPdf(browser, file))[0]?.text.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("Order your lunch here");
    expect(text).toContain("Lunch from 11 to 3");
    expect(text).not.toContain("WhatsApp +231");
    expect(text).not.toContain("Open your camera");

    // The keyboard is back where it was.
    await page.goBack();
    await page.getByText("Texts on the poster").click();
    await page.getByRole("button", { name: /^Title/ }).press("Enter");
    await editor(page).getByLabel("Title").fill("Order your lunch 🍲");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /^Title/ })).toBeFocused();
    await expect(
      page.getByText("We cannot print these signs, so they are left out: 🍲"),
    ).toBeVisible();

    // Changed texts stay, also after closing the page.
    await page.reload();
    await page.getByText("Texts on the poster").click();
    await expect(page.getByRole("button", { name: /^Title/ })).toContainText("Order your lunch");
    await page.getByRole("button", { name: /^How to scan/ }).click();
    await editor(page).getByRole("button", { name: "Put back" }).click();
    await expect(editor(page).getByRole("button", { name: "Put back" })).toBeDisabled();
    await editor(page).getByRole("button", { name: "Done" }).click();
    ({ file } = await download(page));
    text = (await openPdf(browser, file))[0]?.text.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("Open your camera, point it at the code and tap the link.");
  });

  test("an own photo and a poster without internet (TOOL-03)", async ({ page, browser }) => {
    await page.goto("/qr");
    await keptForOffline(page, "/qr");
    await warmed(page);
    await page.context().setOffline(true);
    await chatPoster(page);
    await page.getByRole("button", { name: "Choose a look" }).click();
    await page.getByRole("button", { name: "Your photo", exact: true }).click();
    await page.getByRole("button", { name: "Use this look" }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "shop.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600"><rect width="800" height="600" fill="#2080c0"/><circle cx="400" cy="300" r="200" fill="#f0c040"/></svg>',
      ),
    });
    await expect(page.getByRole("button", { name: /Remove/ })).toBeVisible();
    const { file } = await download(page);
    const [sheet] = await openPdf(browser, file);
    if (!sheet) throw new Error("no page");
    expect(await readCode(page, sheet.picture, "image/png", { width: 794 })).toBe(chat);
    const top = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const pen = new OffscreenCanvas(794, 1123).getContext("2d");
      pen?.drawImage(image, 0, 0);
      return [...(pen?.getImageData(20, 20, 1, 1).data ?? [])].slice(0, 3);
    }, sheet.picture.toString("base64"));
    // The blue of the photo, a little changed by the way photos are saved.
    [0x20, 0x80, 0xc0].forEach((part, i) =>
      expect(Math.abs((top[i] ?? 0) - part)).toBeLessThan(12),
    );
  });

  test("the front page says when work is not saved", async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new Error("refused");
      };
    });
    await page.goto("/qr");
    await page.getByLabel("Website address").fill("palavacorner.example");
    await expect(page.getByText("This phone cannot save")).toBeVisible();
    await page.getByRole("link", { name: /Tools/ }).first().click();
    await expect(
      page.getByText("This is not saved. It is lost when you close this page."),
    ).toBeVisible();
  });

  test("the front page brings a person back to their work", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
    await expect(page.getByText("Go on where you stopped")).toBeHidden();
    await page.getByRole("link", { name: /Make a QR code/ }).click();
    await page.getByLabel("Website address").fill("palavacorner.example/menu");
    await page
      .getByRole("link", { name: /Corex Tools|Tools/ })
      .first()
      .click();
    const back = page.getByRole("link", { name: /QR code: Website/ });
    await expect(back).toContainText("palavacorner.example/menu");
    await back.click();
    await expect(page.getByLabel("Website address")).toHaveValue("palavacorner.example/menu");
    await page.goto("/");
    await page.getByRole("button", { name: "Clear everything" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Clear everything" }).click();
    await expect(page.getByText("Go on where you stopped")).toBeHidden();
  });
});

test("the poster, its looks and the front page are easy to reach at every width (TOOL-08)", async ({
  page,
}) => {
  const all = async () => {
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
    }
  };
  await page.goto("/qr");
  await page.getByRole("button", { name: "It is mine. Save my work here." }).click();
  await page.getByLabel("Website address").fill("palavacorner.example");
  await next(page, "A4 poster");
  await page.getByText("Texts on the poster").click();
  await all();
  await page.getByRole("button", { name: "Choose a look" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Choose a look");
  await all();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your poster is ready");
  await page.goto("/");
  await expect(page.getByText("Go on where you stopped")).toBeVisible();
  await all();
});
