import type { Browser } from "@playwright/test";
import { readFileSync } from "node:fs";
import type * as Pdf from "../../apps/tools/node_modules/pdfjs-dist";

export type PdfPage = {
  /** Size in points: A4 is 595 by 842. */
  width: number;
  height: number;
  text: string;
  /** The page as a PNG picture, as another program shows it. */
  picture: Buffer;
};

const build = "apps/tools/node_modules/pdfjs-dist/legacy/build/";

/** Opens a downloaded PDF with a program that is not part of Corex Tools (pdf.js). */
export async function openPdf(browser: Browser, file: Buffer, wide = 1588): Promise<PdfPage[]> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("http://pdf.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return name
      ? route.fulfill({ contentType: "text/javascript", body: readFileSync(build + name) })
      : route.fulfill({ contentType: "text/html", body: "<!doctype html><title>PDF</title>" });
  });
  await page.goto("http://pdf.test/");
  const pages = await page.evaluate(
    async ({ base64, wide }) => {
      const address = "/pdf.min.mjs";
      const pdf = (await import(address)) as typeof Pdf;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const document_ = await pdf.getDocument({ data }).promise;
      const found = [];
      for (let n = 1; n <= document_.numPages; n++) {
        const sheet = await document_.getPage(n);
        const size = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: wide / size.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await sheet.render({ canvas, viewport }).promise;
        const { items } = await sheet.getTextContent();
        found.push({
          width: Math.round(size.width),
          height: Math.round(size.height),
          text: items
            .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
            .join(""),
          picture: canvas.toDataURL("image/png").split(",")[1] ?? "",
        });
      }
      return found;
    },
    { base64: file.toString("base64"), wide },
  );
  await context.close();
  return pages.map((p) => ({ ...p, picture: Buffer.from(p.picture, "base64") }));
}

/** How much two pictures of a page differ, from 0 (the same) to 1. Edges of letters count little. */
export async function difference(browser: Browser, one: Buffer, other: Buffer): Promise<number> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const share = await page.evaluate(
    async (files) => {
      const points = await Promise.all(
        files.map(async (file) => {
          const image = new Image();
          image.src = `data:image/png;base64,${file}`;
          await image.decode();
          const canvas = new OffscreenCanvas(200, 283);
          const pen = canvas.getContext("2d");
          if (!pen) throw new Error("no canvas");
          pen.imageSmoothingQuality = "high";
          pen.drawImage(image, 0, 0, 200, 283);
          return pen.getImageData(0, 0, 200, 283).data;
        }),
      );
      const [a, b] = points;
      if (!a || !b) return 1;
      let far = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > 90) far++;
      return far / (a.length / 4);
    },
    [one.toString("base64"), other.toString("base64")],
  );
  await context.close();
  return share;
}
