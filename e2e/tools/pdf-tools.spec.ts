import { writeFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { dict, lockedPdf, makePdf, PDFName, signedPdf } from "../../apps/tools/lib/pdf/testing";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { codeFor, newAddress } from "./accounts";
import { press, title } from "./invoices";
import { keptForOffline, leaks, notAllowed, warmed, watchedBrowser } from "./network";
import { openPdf } from "./pdf";
import { download, smallPhone } from "./qr";

const line = "Made with Corex Tools";
const megabyte = 1024 * 1024;

const pdfFile = (name: string, bytes: Uint8Array) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(bytes),
});
const numbered = async (name: string, words: string[]) =>
  pdfFile(name, await makePdf({ pages: words }));

/** The first box for files: the large one, or the one behind "Add" and "Choose another file". */
const choose = (page: Page, files: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0]) =>
  page.locator('input[type="file"]').first().setInputFiles(files);
const card = (page: Page, number: number, was: string | number) =>
  page.getByRole("button", {
    name: typeof was === "number" ? `Page ${number} was page ${was}` : `Page ${number} ${was}`,
    exact: true,
  });
const ready = (page: Page) =>
  expect(page.getByRole("heading", { level: 1, name: "Your file is ready" })).toBeVisible({
    timeout: 30_000,
  });

/** What each page of a PDF says, without the Corex line. */
const says = async (browser: Browser, file: Buffer) =>
  (await openPdf(browser, file, 400)).map(({ text }) => text.split(line)[0]?.trim());

/**
 * A photo as a phone takes it: held on its side, so the file says "turn me", with the place
 * where it was taken. What is up has a dark bar.
 */
async function photo(page: Page, { wide = 400, high = 300, turned = true } = {}): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w = 1, h = 1, side]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("no canvas");
      pen.fillStyle = "#dfe8ff";
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = "#102030";
      // Turned a quarter to the right, the left edge is up.
      if (side) pen.fillRect(0, 0, w / 5, h);
      else pen.fillRect(0, 0, w, h / 5);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "";
    },
    [wide, high, turned ? 1 : 0],
  );
  const jpeg = Buffer.from(base64, "base64");
  // A small EXIF part, written by hand: the turn, the camera and a list with the place.
  const camera = Buffer.from("SecretCamera\0\0");
  const place = Buffer.from("GPS-6.3156N-10.8074W\0\0");
  const entry = (tag: number, type: number, count: number, value: number) => {
    const out = Buffer.alloc(12);
    out.writeUInt16BE(tag, 0);
    out.writeUInt16BE(type, 2);
    out.writeUInt32BE(count, 4);
    if (type === 3) out.writeUInt16BE(value, 8);
    else out.writeUInt32BE(value, 8);
    return out;
  };
  const list = 8 + 2 + 3 * 12 + 4;
  const gps = list + camera.length;
  const tiff = Buffer.concat([
    Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 3]),
    entry(0x010f, 2, camera.length, list),
    // 8: the left edge of the picture is the bottom; 6: it is the top.
    entry(0x0112, 3, 1, turned ? 6 : 1),
    entry(0x8825, 4, 1, gps),
    Buffer.alloc(4),
    camera,
    Buffer.from([0, 1]),
    entry(0x001b, 7, place.length, gps + 18),
    Buffer.alloc(4),
    place,
  ]);
  const body = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
const photos = (buffer: Buffer, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    name: `photo-${i + 1}.jpg`,
    mimeType: "image/jpeg",
    buffer,
  }));

/** How light a place of a picture is, from 0 to 255. `x` and `y` go from 0 to 1. */
async function light(page: Page, png: Buffer, places: [x: number, y: number][]) {
  return page.evaluate(
    async ({ base64, places }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("no canvas");
      pen.drawImage(image, 0, 0);
      return places.map(
        ([x, y]) => pen.getImageData(x * canvas.width, y * canvas.height, 1, 1).data[0] ?? 0,
      );
    },
    { base64: png.toString("base64"), places },
  );
}

test.describe("on a phone", () => {
  test.use(smallPhone);

  test("pages move, turn, go away and come back (TOOL-17)", async ({ page, browser }) => {
    await page.goto("/pdf");
    await page.getByRole("link", { name: /Put pages in order/ }).click();
    await title(page, "Put pages in order");
    await choose(page, await numbered("letter.pdf", ["One", "Two", "Three", "Four"]));
    await expect(page.getByText("4 pages now, 4 in the original")).toBeVisible();
    await card(page, 3, 3).click();
    await expect(page.getByText("Page 3 is chosen")).toBeVisible();
    await press(page, "Move page 3 earlier");
    await press(page, "Move page 2 earlier");
    await press(page, "Turn page 1");
    await card(page, 4, 4).click();
    await press(page, "Delete page 4");
    await expect(page.getByText("Page 4 is deleted").last()).toBeVisible();
    await press(page, "Undo");
    await expect(page.getByText("4 pages now, 4 in the original")).toBeVisible();
    await card(page, 2, 1).click();
    await press(page, "Delete page 2");
    await press(page, "Make the PDF");
    await ready(page);
    const { name, file } = await download(page);
    expect(name).toBe("letter-new.pdf");
    const pages = await openPdf(browser, file);
    expect(pages.map(({ text }) => text.split(line)[0]?.trim())).toEqual(["Three", "Two", "Four"]);
    // The turned page lies on its side, and the line stands below what is seen (TOOL-22).
    expect(pages[0]?.width).toBe(842);
    expect(pages[0]?.height).toBeGreaterThan(595);
    for (const one of pages) expect(one.text).toContain(line);
    // Nothing of a page that was deleted stays in the file.
    expect(file.includes("One")).toBe(false);
    // The finished pages can be seen, and the work is still open.
    await title(page, "Your file is saved");
    await press(page, /^Change something/);
    await expect(page.getByText("3 pages now, 4 in the original")).toBeVisible();
  });

  test("a page is dragged with a finger, and pages of another file come in", async ({
    page,
    browser,
  }) => {
    await page.goto("/pdf/order");
    await choose(page, await numbered("a.pdf", ["One", "Two"]));
    await expect(card(page, 2, 2)).toBeVisible();
    const [from, to] = [await card(page, 1, 1).boundingBox(), await card(page, 2, 2).boundingBox()];
    if (!from || !to) throw new Error("no cards");
    // A real finger: held for a moment, then moved.
    const finger = await page.context().newCDPSession(page);
    const at = (type: string, x?: number, y?: number) =>
      finger.send("Input.dispatchTouchEvent", {
        type: type as "touchStart",
        touchPoints: x === undefined ? [] : [{ x, y: y ?? 0 }],
      });
    const y = from.y + 60;
    await at("touchStart", from.x + 60, y);
    await page.waitForTimeout(400);
    for (let step = 1; step <= 8; step++)
      await at("touchMove", from.x + 60 + ((to.x - from.x) * step) / 8, y);
    await at("touchEnd");
    await expect(card(page, 1, 2)).toBeVisible();
    await choose(page, await numbered("b.pdf", ["Three"]));
    await expect(page.getByText("3 pages now, 3 in the originals")).toBeVisible();
    await press(page, "Make the PDF");
    await ready(page);
    expect(await says(browser, (await download(page)).file)).toEqual(["Two", "One", "Three"]);
  });

  test("what is done while another file opens is not lost", async ({ page }) => {
    await page.goto("/pdf/order");
    await choose(page, await numbered("a.pdf", ["One", "Two", "Three"]));
    await card(page, 1, 1).click();
    // A long file takes a moment; the page is deleted before it is there.
    const long = await numbered(
      "b.pdf",
      Array.from({ length: 150 }, () => "x"),
    );
    await page.evaluate(() => {
      const start = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, ...message: [unknown]) {
        setTimeout(() => start.apply(this, message), 900);
      };
    });
    await choose(page, long);
    await expect(page.getByRole("button", { name: "Opening…" })).toBeDisabled();
    await press(page, "Delete page 1");
    await expect(page.getByText("152 pages now, 153 in the originals")).toBeVisible();
    await expect(page.getByRole("button", { name: "Page 1 a.pdf" })).toBeHidden();
    // Taking the new pages back also makes room again for another file.
    await press(page, "Undo");
    await expect(page.getByText("2 pages now, 3 in the original")).toBeVisible();
    await choose(page, { ...long, name: "c.pdf" });
    await expect(page.getByText("152 pages now, 153 in the originals")).toBeVisible();
  });

  test("files are joined in their order, and a locked one is left out (TOOL-17)", async ({
    page,
    browser,
  }) => {
    await page.goto("/pdf/join");
    await choose(page, [
      await numbered("first.pdf", ["A1", "A2"]),
      pdfFile("bank-statement.pdf", await lockedPdf("secret")),
      await numbered("second.pdf", ["B1"]),
    ]);
    await expect(page.getByText("One file is locked")).toBeVisible();
    await expect(page.getByText(/bank-statement\.pdf has a password/)).toBeVisible();
    await press(page, "Move second.pdf up");
    await press(page, "Leave it out and join 2 files");
    await ready(page);
    const { name, file } = await download(page);
    expect(name).toBe("second-and-1-more.pdf");
    expect(await says(browser, file)).toEqual(["B1", "A1", "A2"]);
  });

  test("pages are taken out, together or one by one", async ({ page, browser }) => {
    await page.goto("/pdf/split");
    await choose(page, await numbered("report.pdf", ["P1", "P2", "P3", "P4", "P5"]));
    await page.getByLabel("Pages", { exact: true }).fill("1-2, 9");
    await expect(page.getByText(/Type numbers from 1 to 5/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose a page first" })).toBeDisabled();
    await page.getByLabel("Pages", { exact: true }).fill("1-2");
    await press(page, "Page 5");
    await expect(page.getByLabel("Pages", { exact: true })).toHaveValue("1-2, 5");
    await press(page, "Take out these 3 pages");
    await ready(page);
    const one = await download(page);
    expect(one.name).toBe("report-pages-1-2-5.pdf");
    expect(await says(browser, one.file)).toEqual(["P1", "P2", "P5"]);
    await press(page, /^Change something/);
    await page.getByText("One PDF for each page").click();
    await press(page, "Take out these 3 pages");
    await ready(page);
    const packet = await download(page);
    expect(packet.name).toBe("report-pages.zip");
    for (const name of ["report-page-1.pdf", "report-page-2.pdf", "report-page-5.pdf"])
      expect(packet.file.includes(name)).toBe(true);
    // "Another file" starts from nothing. A long name keeps its page numbers.
    await press(page, /^Do the same with another file/);
    await expect(page.getByRole("button", { name: "Choose a PDF" })).toBeVisible();
    await choose(page, await numbered(`${"a-very-long-name-".repeat(6)}.pdf`, ["1", "2"]));
    await press(page, "Choose all");
    await page.getByText("One PDF for each page").click();
    await press(page, "Take out these 2 pages");
    await ready(page);
    const names = page.getByRole("listitem").filter({ hasText: /-page-[12]\.pdf$/ });
    await expect(names).toHaveCount(2);
  });

  test("photos lose their place and stand the right way up (TOOL-17)", async ({
    page,
    browser,
  }) => {
    await page.goto("/pdf/photos");
    const buffer = await photo(page);
    // The test photo really holds what must go.
    expect(buffer.includes("SecretCamera") && buffer.includes("GPS-6.3156N")).toBe(true);
    await choose(page, photos(buffer, 2));
    await expect(page.getByText("2 photos on 2 pages")).toBeVisible();
    await page.getByText("As the photo").click();
    await page.getByText("None", { exact: true }).click();
    await press(page, "Make the PDF");
    await ready(page);
    const { file } = await download(page);
    for (const secret of ["SecretCamera", "GPS-", "Exif"])
      expect(file.includes(secret)).toBe(false);
    const pages = await openPdf(browser, file, 600);
    expect(pages).toHaveLength(2);
    const [first] = pages;
    if (!first) throw new Error("no page");
    // Upright, with the dark bar up.
    expect(first.height).toBeGreaterThan(first.width);
    const [top, middle] = await light(page, first.picture, [
      [0.5, 0.05],
      [0.5, 0.5],
    ]);
    expect(top).toBeLessThan(60);
    expect(middle).toBeGreaterThan(200);
    expect(first.text).toContain(line);
    // Turned by hand: the bar goes to the right.
    await press(page, /^Change something/);
    await page.getByRole("button", { name: "Photo 1 photo-1.jpg" }).click();
    // Five quick taps count as five, which is once around and one more, also when the phone needs a moment for each.
    for (let tap = 1; tap <= 5; tap++) await press(page, "Turn photo 1");
    await expect(page.getByText("Photo 1 is turned").last()).toBeVisible();
    await press(page, "Make the PDF");
    await ready(page);
    const [turned] = await openPdf(browser, (await download(page)).file, 600);
    if (!turned) throw new Error("no page");
    expect(turned.width).toBeGreaterThan(turned.height);
    const [right, left] = await light(page, turned.picture, [
      [0.95, 0.4],
      [0.05, 0.4],
    ]);
    expect(right).toBeLessThan(60);
    expect(left).toBeGreaterThan(200);
  });

  test("a PDF becomes pictures, with the line below the page (TOOL-22)", async ({ page }) => {
    await page.goto("/pdf/pictures");
    await choose(
      page,
      pdfFile(
        "flyer.pdf",
        await makePdf({
          pages: ["Flyer"],
          more: (_, [sheet]) => sheet?.drawRectangle({ x: 0, y: 0, width: 595, height: 842 }),
        }),
      ),
    );
    await page.getByText("PNG", { exact: true }).click();
    await press(page, "Make the picture");
    await ready(page);
    const { name, file } = await download(page);
    expect(name).toBe("flyer-page-1.png");
    const [wide, high] = [file.readUInt32BE(16), file.readUInt32BE(20)];
    expect(wide).toBe(1200);
    // The whole page is there, and the picture is longer for the line.
    const pageEnds = (1200 * 842) / 595 / high;
    expect(pageEnds).toBeLessThan(0.97);
    const spots: [number, number][] = [
      [0.5, 0.004],
      [0.5, pageEnds - 0.01],
      [0.05, pageEnds + 0.01],
    ];
    const [top, end, below] = await light(page, file, spots);
    expect(top).toBeLessThan(20);
    expect(end).toBeLessThan(20);
    expect(below).toBeGreaterThan(240);
    const words = await light(
      page,
      file,
      Array.from({ length: 400 }, (_, i) => [0.3 + i * 0.001, pageEnds + (1 - pageEnds) * 0.6]),
    );
    expect(Math.min(...words)).toBeLessThan(200);
  });

  test("pictures of the file before do not come back (TOOL-05)", async ({ page }) => {
    await page.goto("/pdf/pictures");
    await choose(page, await numbered("first.pdf", ["First"]));
    await press(page, "Make the picture");
    await ready(page);
    await page.goBack();
    await choose(page, await numbered("second.pdf", ["Second"]));
    await expect(page.getByText("second.pdf")).toBeVisible();
    await page.goForward();
    await page.waitForTimeout(300);
    await title(page, "PDF to pictures");
    await expect(page.getByText("second.pdf")).toBeVisible();
  });

  test("a signed file asks first (TOOL-17)", async ({ page, browser }) => {
    await page.goto("/pdf/order");
    await choose(page, pdfFile("rental-contract.pdf", await signedPdf()));
    await expect(page.getByText("This file is signed")).toBeVisible();
    await expect(page.getByText(/also the small Corex line/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Make the PDF" })).toBeHidden();
    await press(page, "Make a changed copy anyway");
    await press(page, "Make the PDF");
    await ready(page);
    expect(await says(browser, (await download(page)).file)).toEqual(["Rental contract"]);
  });

  test("every file that does not work says what to do (TOOL-07, TOOL-17)", async ({ page }) => {
    const words: [name: string, bytes: Uint8Array, text: RegExp][] = [
      ["letter.docx", Buffer.from("PK not a PDF"), /not a PDF.*Choose/],
      ["empty.pdf", Buffer.alloc(0), /Choose|Try/],
      ["broken.pdf", Buffer.from("%PDF-1.7\nnothing more"), /Try|Choose/],
      ["locked.pdf", await lockedPdf("x"), /has a password/],
    ];
    for (const path of ["/pdf/order", "/pdf/split", "/pdf/pictures"]) {
      await page.goto(path);
      for (const [name, bytes, text] of words) {
        await choose(page, pdfFile(name, bytes));
        // The last word of the file name, so that an old message does not count.
        await expect(page.getByText(name).first()).toBeVisible();
        if (path === "/pdf/pictures" && name === "locked.pdf")
          await expect(page.getByText(/Ask the sender for a copy/)).toBeVisible();
        else await expect(page.getByText(text).first()).toBeVisible();
        await expect(page.getByText("Choose another file", { exact: true })).toBeVisible();
      }
      // After all that, a good file still opens.
      await choose(page, await numbered("good.pdf", ["Good"]));
      await expect(page.getByText("good.pdf")).toBeVisible();
    }
    await page.goto("/pdf/photos");
    await choose(page, { name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
    await expect(page.getByText("note.txt: not added")).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose photos" })).toBeVisible();
    // The kind of photo that some phones keep and most browsers cannot open.
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic0000mif1heic")]);
    await choose(page, { name: "IMG_1.HEIC", mimeType: "image/heic", buffer: heic });
    await expect(page.getByText("IMG_1.HEIC: not added")).toBeVisible();
    await expect(page.getByText(/JPG/)).toBeVisible();
  });

  test("files just below and just above the limit (TOOL-16)", async ({ page }, info) => {
    test.slow();
    // Files of this size go through the disk; Playwright sends no more than 50 MB itself.
    const heavy = async (name: string, megabytes: number) => {
      const bytes = await makePdf({
        pages: ["Heavy"],
        more: (pdf) => {
          const scan = pdf.context.stream(new Uint8Array(megabytes * megabyte).fill(7), {});
          pdf.catalog.set(PDFName.of("Heavy"), pdf.context.register(scan));
        },
      });
      const path = info.outputPath(name);
      writeFileSync(path, bytes);
      return path;
    };
    await page.goto("/pdf/order");
    await choose(page, await heavy("too-heavy.pdf", 50));
    await expect(page.getByText(/too big for a phone: 50 MB is the most/)).toBeVisible();
    await choose(page, await heavy("heavy.pdf", 49.5));
    await expect(page.getByText("1 page now, 1 in the original")).toBeVisible({ timeout: 20_000 });

    const long = (count: number) => makePdf({ pages: Array.from({ length: count }, () => "x") });
    await page.goto("/pdf/order");
    await choose(page, pdfFile("too-long.pdf", await long(201)));
    await expect(page.getByText(/200 pages are the most/)).toBeVisible();
    await choose(page, pdfFile("long.pdf", await long(200)));
    await expect(page.getByText("200 pages now, 200 in the original")).toBeVisible();
    // The limit counts for everything in the job together.
    await choose(page, await numbered("one-more.pdf", ["x"]));
    await expect(page.getByText("one-more.pdf was not added")).toBeVisible();
    await press(page, "Go on without it");
    await press(page, "Make the PDF");
    await ready(page);
    await expect(page.getByText(/^PDF, 200 pages/)).toBeVisible();
  });

  test("40 photos work, the 41st says so, and Cancel stops in the middle (TOOL-16)", async ({
    page,
  }) => {
    test.slow();
    await page.goto("/pdf/photos");
    const large = await photo(page, { wide: 2400, high: 1800 });
    await choose(page, photos(large, 40));
    await expect(page.getByText(/^[3-9] of 40$/)).toBeVisible();
    await press(page, "Cancel");
    await expect(page.getByRole("button", { name: "Choose photos" })).toBeVisible();
    await page.waitForTimeout(600);
    await expect(page.getByRole("button", { name: "Choose photos" })).toBeVisible();
    await choose(page, photos(await photo(page), 41));
    await expect(page.getByText("1 more: not added")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("40 photos on 40 pages")).toBeVisible();
    await press(page, "Make the PDF");
    await ready(page);
    await expect(page.getByText(/^PDF, 40 pages/)).toBeVisible();
  });

  test("Cancel in the middle of a long job, and then it still works (TOOL-16)", async ({
    page,
  }) => {
    await page.goto("/pdf/pictures");
    const pages = Array.from({ length: 60 }, (_, i) => `Page ${i + 1}`);
    await choose(page, await numbered("long.pdf", pages));
    await press(page, "Make 60 pictures");
    await expect(page.getByText(/^([2-9]|[1-4]\d) of 60$/)).toBeVisible();
    await press(page, "Cancel");
    await expect(page.getByRole("button", { name: "Make 60 pictures" })).toBeVisible();
    await page.waitForTimeout(500);
    await title(page, "PDF to pictures");
    await choose(page, await numbered("short.pdf", ["Short"]));
    await press(page, "Make the picture");
    await ready(page);
  });

  test("a file from outside cannot run anything (TOOL-09)", async ({ page, browser }) => {
    const bytes = await makePdf({
      pages: ["Trap"],
      more: ({ context, catalog }, [sheet]) => {
        const run = dict(context, { S: "JavaScript", JS: "app.alert('planted')" });
        catalog.set(PDFName.of("OpenAction"), run);
        sheet?.node.set(PDFName.of("AA"), dict(context, { O: run }));
      },
    });
    let asked = false;
    page.on("dialog", (dialog) => {
      asked = true;
      void dialog.dismiss();
    });
    await page.goto("/pdf/order");
    await choose(page, pdfFile("trap.pdf", bytes));
    await press(page, "Make the PDF");
    await ready(page);
    const { file } = await download(page);
    expect(asked).toBe(false);
    expect(file.includes("JavaScript") || file.includes("OpenAction")).toBe(false);
    expect(await says(browser, file)).toEqual(["Trap"]);
  });

  test("a file can be finished when the internet goes away in the middle (TOOL-03)", async ({
    page,
    browser,
  }) => {
    for (const path of ["/pdf/join", "/pdf/pictures"]) {
      await page.goto(path);
      const files = [await numbered("a.pdf", ["A"]), await numbered("b.pdf", ["B"])];
      await choose(page, path === "/pdf/join" ? files : files.slice(0, 1));
      await expect(page.getByText("a.pdf")).toBeVisible();
      await warmed(page);
      await page.context().setOffline(true);
      await press(page, path === "/pdf/join" ? "Join 2 files" : "Make the picture");
      await ready(page);
      if (path === "/pdf/join") {
        await expect(page.getByRole("img", { name: "Page 1 of 2" })).toBeVisible();
        const pages = await openPdf(browser, (await download(page)).file, 400);
        expect(pages[0]?.text).toContain(line);
      }
      await page.context().setOffline(false);
    }
  });

  test("works without internet once a PDF was opened (TOOL-03, TOOL-04)", async ({
    page,
    browser,
  }) => {
    await page.goto("/pdf/order");
    await choose(page, await numbered("before.pdf", ["Before"]));
    await expect(card(page, 1, 1).locator("img")).toBeVisible();
    await keptForOffline(page, "/pdf/order");
    await warmed(page);
    await page.context().setOffline(true);
    await page.reload();
    await choose(page, await numbered("after.pdf", ["After", "Later"]));
    await expect(card(page, 2, 2).locator("img")).toBeVisible();
    await press(page, "Make the PDF");
    await ready(page);
    await expect(page.getByRole("img", { name: "Page 1 of 2" })).toBeVisible();
    expect(await says(browser, (await download(page)).file)).toEqual(["After", "Later"]);
    // "Clear everything" lets go of the open file as well.
    await press(page, "Clear everything");
    await page.getByRole("dialog").getByRole("button", { name: "Clear everything" }).click();
    await title(page, "Put pages in order");
    await expect(page.getByRole("button", { name: "Choose a PDF" })).toBeVisible();
  });

  test("nothing of a PDF or a photo leaves the phone (TOOL-01)", async ({ browser, baseURL }) => {
    const watch = await watchedBrowser(browser, { ...smallPhone, baseURL });
    const page = await watch.context.newPage();
    const words = ["Zebra-4417", "Zebra-5528", "SecretCamera", "GPS-6.3156N"];
    const file = await numbered(`Zebra-5528.pdf`, ["Zebra-4417", "x"]);
    await page.goto("/pdf/order");
    await choose(page, file);
    await press(page, "Make the PDF");
    await ready(page);
    await expect(page.getByRole("img", { name: "Page 2 of 2" })).toBeVisible();
    await download(page);
    await page.goto("/pdf/pictures");
    await choose(page, file);
    await press(page, "Make 2 pictures");
    await ready(page);
    await download(page);
    await page.goto("/pdf/photos");
    await choose(page, photos(await photo(page), 1));
    await press(page, "Make the PDF");
    await ready(page);
    await download(page);
    await page.waitForLoadState("networkidle");
    expect(leaks(watch.sent, words)).toEqual([]);
    expect(notAllowed(watch.sent)).toEqual([]);
    await watch.close();
  });
});

test("joining on the way gives the same file without the line (TOOL-22, ACC-07)", async ({
  page,
  browser,
}, info) => {
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `home-${info.testId}-${Date.now()}` });
  await page.goto("/pdf/join");
  await choose(page, [await numbered("a.pdf", ["A"]), await numbered("b.pdf", ["B"])]);
  await press(page, "Join 2 files");
  await ready(page);
  await press(page, "Download without watermark");
  const email = newAddress("pdf");
  await page.getByLabel("Your name").fill("Mary Kollie");
  await page.getByLabel("Email").fill(email);
  await press(page, "Send me the code");
  await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
  await press(page, "Continue");
  await expect(page.getByText(/The line is gone/)).toBeVisible();
  const pages = await openPdf(browser, (await download(page)).file, 400);
  expect(pages.map(({ text }) => text.trim())).toEqual(["A", "B"]);
  // Without the line the pages keep their size.
  expect(pages.map(({ height }) => height)).toEqual([842, 842]);
});

test("on a computer pages are dragged with the mouse", async ({ page }) => {
  await setWidth(page, 1280);
  await page.goto("/pdf/order");
  await expect(page.getByText("Your file stays on this computer")).toBeVisible();
  await expect(page.getByText("Is this your own computer?")).toBeHidden();
  await choose(page, await numbered("a.pdf", ["One", "Two", "Three"]));
  const [from, to] = [await card(page, 1, 1).boundingBox(), await card(page, 3, 3).boundingBox()];
  if (!from || !to) throw new Error("no cards");
  await page.mouse.move(from.x + 80, from.y + 80);
  await page.mouse.down();
  await page.mouse.move(to.x + 80, to.y + 80, { steps: 12 });
  await page.mouse.up();
  await expect(card(page, 3, 1)).toBeVisible();
  // Everything works with the keyboard as well, also right after the mouse.
  await page.waitForTimeout(350);
  await card(page, 1, 2).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, 1, 2)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Move page 3 earlier" }).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, 2, 1)).toBeVisible();
  await expect(page.getByRole("button", { name: "Move page 2 earlier" })).toBeFocused();
});

test("pages get their pictures after a moment without internet (TOOL-07)", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await page.goto("/pdf/order");
  let refused = 0;
  await page.route("**/_next/static/**", async (route) => {
    const answer = await route.fetch();
    const isDrawing = (await answer.text()).includes("PasswordException");
    if (isDrawing && route.request().resourceType() === "script" && refused < 1) {
      refused += 1;
      await route.abort();
    } else await route.fulfill({ response: answer });
  });
  await choose(page, await numbered("a.pdf", ["One"]));
  await expect(card(page, 1, 1).locator("img")).toBeVisible({ timeout: 15_000 });
  expect(refused).toBe(1);
  await context.close();
});

test("every PDF screen is easy to reach at every width (TOOL-08)", async ({ page }) => {
  test.slow();
  const check = async () => {
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 360 || width === 1440) await expectNoSeriousA11yViolations(page);
    }
  };
  const longName = `${"a-very-long-name-".repeat(6)}.pdf`;
  const good = await numbered(longName, ["One", "Two", "Three"]);
  await page.goto("/pdf/order");
  await choose(page, good);
  await card(page, 1, 1).click();
  await page.getByRole("button", { name: "Delete page 1" }).click();
  await check();
  await press(page, "Make the PDF");
  await ready(page);
  await check();
  await download(page);
  await title(page, "Your file is saved");
  await check();
  await page.goto("/pdf/join");
  await choose(page, [
    good,
    pdfFile("locked.pdf", await lockedPdf("x")),
    pdfFile("signed.pdf", await signedPdf()),
  ]);
  await expect(page.getByText("One file is locked")).toBeVisible();
  await check();
  await page.goto("/pdf/split");
  await choose(page, good);
  await press(page, "Choose all");
  await check();
  await page.goto("/pdf/photos");
  await choose(page, photos(await photo(page), 3));
  await expect(page.getByText("3 photos on 3 pages")).toBeVisible();
  await check();
  await page.goto("/pdf/pictures");
  await choose(page, good);
  await expect(page.getByRole("button", { name: "Make 3 pictures" })).toBeVisible();
  await check();
  await press(page, "Make 3 pictures");
  await ready(page);
  await check();
});
