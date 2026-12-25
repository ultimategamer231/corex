// Draws a page on the screen and into picture files.
import { eachLetter } from "./letters";
import type { Page } from "./page";
import { CLOSE, CUBIC, eachStep, LINE, MOVE, type Path, QUAD } from "./path";

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function toPath2D(path: Path): Path2D {
  const out = new Path2D();
  const n = (at: number) => path[at] ?? 0;
  eachStep(path, (op, i) => {
    if (op === MOVE) out.moveTo(n(i), n(i + 1));
    else if (op === LINE) out.lineTo(n(i), n(i + 1));
    else if (op === QUAD) out.quadraticCurveTo(n(i), n(i + 1), n(i + 2), n(i + 3));
    else if (op === CUBIC)
      out.bezierCurveTo(n(i), n(i + 1), n(i + 2), n(i + 3), n(i + 4), n(i + 5));
    else if (op === CLOSE) out.closePath();
  });
  return out;
}

/** Letters come back many times on a page, so each shape is made ready once. */
const shapes = new WeakMap<Path, Path2D>();
function letterShape(outline: Path): Path2D {
  const known = shapes.get(outline) ?? toPath2D(outline);
  shapes.set(outline, known);
  return known;
}

/** Draws the page. `left` and `top` are the place of the page that lands in the corner. */
export function drawPage(pen: Pen, page: Page, scale: number, left = 0, top = 0) {
  const home = [scale, 0, 0, scale, -left * scale, -top * scale] as const;
  pen.setTransform(...home);
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, page.w, page.h);
  pen.imageSmoothingQuality = "high";
  for (const item of page.items) {
    if (item.kind === "fill") {
      pen.fillStyle = item.color;
      pen.fill(toPath2D(item.path));
    } else if (item.kind === "stroke") {
      pen.strokeStyle = item.color;
      pen.lineWidth = item.width;
      pen.lineCap = item.round ? "round" : "butt";
      pen.lineJoin = item.round ? "round" : "miter";
      pen.setLineDash(item.dash ?? []);
      pen.stroke(toPath2D(item.path));
    } else if (item.kind === "image") {
      pen.save();
      if (item.clip) pen.clip(toPath2D(item.clip));
      pen.drawImage(item.picture.source, item.x, item.y, item.w, item.h);
      pen.restore();
    } else {
      pen.fillStyle = item.style.color;
      eachLetter(item, ({ x, scale: s, outline }) => {
        // y points up in font files, and down on the page.
        const k = s * scale;
        if (item.turned)
          pen.setTransform(0, -k, -k, 0, (item.x - left) * scale, (item.y - x - top) * scale);
        else pen.setTransform(k, 0, 0, -k, (item.x + x - left) * scale, (item.y - top) * scale);
        pen.fill(letterShape(outline));
      });
      pen.setTransform(...home);
    }
  }
}

/** A page as a picture file. `pixels` is its width. */
export async function pageToPicture(
  page: Page,
  pixels: number,
  type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const scale = pixels / page.w;
  canvas.width = Math.round(pixels);
  canvas.height = Math.round(page.h * scale);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no-canvas");
  drawPage(pen, page, scale);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  // Phones give memory back sooner when the drawing is made small.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("no-canvas");
  return blob;
}
