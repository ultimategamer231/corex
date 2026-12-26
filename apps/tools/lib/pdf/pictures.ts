"use client";
// Pictures of the pages of an opened PDF, drawn by pdf.js. It reads the file in the
// background and never runs what is written in it: scripts need a part that is not here.
import type * as Library from "pdfjs-dist";
import { drawPage } from "../draw/canvas";
import type { Page } from "../draw/page";
import { ToolError } from "../errors";
import { PDF_FILES } from "../offline";
import { isPdf } from "./is-pdf";

/** Phones refuse larger drawings, or run out of memory. */
const MOST_POINTS = 16_000_000;

export type PageSource = {
  count: number;
  /**
   * A page as a picture, `wide` points wide or as large as a phone can draw. With `line`
   * the Corex line stands below it.
   */
  picture: (
    page: number,
    wide: number,
    options?: { type?: "image/jpeg" | "image/png"; line?: Page | null; signal?: AbortSignal },
  ) => Promise<{ blob: Blob; width: number; height: number }>;
  close: () => void;
};

let library: Promise<typeof Library> | undefined;

const load = () =>
  (library ??= import("pdfjs-dist/legacy/build/pdf.mjs").catch((error: unknown) => {
    library = undefined;
    throw error;
  }));

export async function openPages(file: Blob): Promise<PageSource> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) throw new ToolError("not-a-pdf");
  let pdf: typeof Library;
  let background: Worker;
  try {
    pdf = await load();
    background = new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
      { type: "module" },
    );
  } catch {
    throw new ToolError("pdf-not-started");
  }
  const worker = pdf.PDFWorker.create({ port: background });
  const failed = new Promise<never>((_, reject) => {
    background.addEventListener("error", (event) => {
      event.preventDefault();
      reject(new ToolError("pdf-not-started"));
    });
  });
  // Only one of the two below listens to it at a time.
  failed.catch(() => undefined);
  const close = () => {
    worker.destroy();
    background.terminate();
  };
  const files = `${location.origin}${PDF_FILES}/${pdf.version}/`;
  let opened: Library.PDFDocumentProxy;
  try {
    opened = await Promise.race([
      failed,
      pdf.getDocument({
        data: bytes,
        worker,
        verbosity: 0,
        // Letters and picture kinds that a file expects to be there already.
        cMapUrl: files,
        standardFontDataUrl: files,
        wasmUrl: files,
        // Our pages do not allow this kind of code; the slower way does the same.
        useWasm: false,
        useSystemFonts: false,
        maxImageSize: 100_000_000,
      }).promise,
    ]);
  } catch (error) {
    close();
    if (error instanceof ToolError) throw error;
    const name = error instanceof Error ? error.name : "";
    throw new ToolError(name === "PasswordException" ? "pdf-locked" : "pdf-damaged");
  }

  // Some files may be looked at, but their maker does not allow to print them.
  const rights = await opened.getPermissions();
  if (rights && !rights.has(pdf.PermissionFlag.PRINT)) {
    close();
    throw new ToolError("pdf-locked");
  }

  return {
    count: opened.numPages,
    close,
    async picture(number, wide, { type = "image/jpeg", line = null, signal } = {}) {
      const page = await Promise.race([failed, opened.getPage(number + 1)]);
      signal?.throwIfAborted();
      const size = page.getViewport({ scale: 1 });
      const share = line ? line.h / line.w / 2 : 0;
      const largest = Math.sqrt(MOST_POINTS / (size.width * (size.height + size.width * share)));
      const viewport = page.getViewport({ scale: Math.min(wide / size.width, largest) });
      const [width, height] = [
        Math.max(1, Math.round(viewport.width)),
        Math.max(1, Math.round(viewport.height)),
      ];
      const canvas = document.createElement("canvas");
      canvas.width = width;
      // The line is half as wide as the page.
      canvas.height = height + Math.round(width * share);
      const pen = canvas.getContext("2d");
      if (!pen) throw new ToolError("no-memory");
      pen.fillStyle = "#ffffff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      const drawing = page.render({
        canvas: null,
        canvasContext: pen,
        viewport,
        // As it is seen on a screen: notes and filled boxes without a word about printing
        // would be missing in the other way of drawing.
        intent: "display",
      });
      const cancel = () => drawing.cancel();
      signal?.addEventListener("abort", cancel);
      try {
        await Promise.race([failed, drawing.promise]);
      } catch (error) {
        signal?.throwIfAborted();
        throw error instanceof ToolError ? error : new ToolError("pdf-damaged");
      } finally {
        signal?.removeEventListener("abort", cancel);
        page.cleanup();
      }
      if (line) {
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.fillStyle = "#ffffff";
        pen.fillRect(0, height, width, canvas.height - height);
        const scale = width / 2 / line.w;
        drawPage(pen, line, scale, -width / 4 / scale, -height / scale);
      }
      const drawn = { width: canvas.width, height: canvas.height };
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
      canvas.width = canvas.height = 0;
      if (!blob) throw new ToolError("no-memory");
      return { blob, ...drawn };
    },
  };
}
