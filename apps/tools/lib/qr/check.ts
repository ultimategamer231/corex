// The finished picture is scanned before anybody can download it (TOOL-11): as it is, and
// the way a cheap phone may see it, which is small, blurred, pale and slightly turned.
import { drawPage } from "../draw/canvas";
import { contrastRatio, mix } from "../draw/color";
import { CODE_SPOT, type Page } from "../draw/page";
import { type CodeLook, makeCode } from "./code";

export type CodeProblem = "too-light" | "turned-around" | "logo" | "too-much" | "unreadable";

/** Cameras need more contrast than eyes, because paper, light and old printers take some. */
export const NEEDED_CONTRAST = 4.5;

export function colorProblem(color: string, ground: string): CodeProblem | null {
  const ratio = contrastRatio(color, ground);
  // Many phones do not read a light code on a dark ground.
  if (contrastRatio(color, "#ffffff") < contrastRatio(ground, "#ffffff") && ratio >= 1.5)
    return "turned-around";
  return ratio < NEEDED_CONTRAST ? "too-light" : null;
}

type View = { size: number; turn?: number; pale?: number; blur?: number };

const views: View[] = [
  { size: 360 },
  { size: 220, blur: 1.6 },
  { size: 300, pale: 0.45 },
  { size: 320, turn: 7, pale: 0.7 },
];

/** The part of the page a camera sees: the code with a little room around it. */
function aroundCode(page: Page): { x: number; y: number; w: number; h: number } {
  const code = page.spots.find((spot) => spot.from === CODE_SPOT);
  if (!code) return { x: 0, y: 0, w: page.w, h: page.h };
  const room = code.w * 0.08;
  return { x: code.x - room, y: code.y - room, w: code.w + 2 * room, h: code.h + 2 * room };
}

function look(page: Page, { size, turn = 0, pale = 1, blur = 0 }: View): ImageData | null {
  const part = aroundCode(page);
  const [sharp, seen] = [document.createElement("canvas"), document.createElement("canvas")];
  // First smaller, then back to size: what is left is as soft as a bad camera makes it.
  const small = blur ? size / blur : size;
  sharp.width = Math.round(small);
  sharp.height = Math.round((small * part.h) / part.w);
  const pen = sharp.getContext("2d");
  if (!pen) return null;
  const scale = sharp.width / part.w;
  drawPage(pen, page, scale, part.x, part.y);
  const [w, h] = [size, Math.round((size * part.h) / part.w)];
  const edge = Math.round(size * 0.1);
  seen.width = w + 2 * edge;
  seen.height = h + 2 * edge;
  const eye = seen.getContext("2d", { willReadFrequently: true });
  if (!eye) return null;
  eye.fillStyle = "#d8d8d4";
  eye.fillRect(0, 0, seen.width, seen.height);
  eye.translate(seen.width / 2, seen.height / 2);
  eye.rotate((turn * Math.PI) / 180);
  eye.imageSmoothingEnabled = true;
  eye.drawImage(sharp, -w / 2, -h / 2, w, h);
  eye.setTransform(1, 0, 0, 1, 0, 0);
  const image = eye.getImageData(0, 0, seen.width, seen.height);
  if (pale < 1)
    for (let i = 0; i < image.data.length; i++)
      if (i % 4 !== 3) image.data[i] = 128 + ((image.data[i] ?? 0) - 128) * pale;
  sharp.width = seen.width = 0;
  return image;
}

const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Scans the finished page. An empty list means that every view gave the right text. */
export async function checkPage(page: Page, code: CodeLook): Promise<CodeProblem[]> {
  const found: CodeProblem[] = [];
  const colors = colorProblem(code.color, code.ground);
  if (colors) found.push(colors);
  const { default: read } = await import("jsqr");
  let bad = false;
  for (const view of views) {
    await breathe();
    const image = look(page, view);
    const result = image && read(image.data, image.width, image.height);
    if (result?.data !== code.text) {
      bad = true;
      break;
    }
  }
  if (bad) {
    if (code.logo && code.logoSize !== "small") found.push("logo");
    else if (makeCode(code.text, code.logo !== null).size > 61) found.push("too-much");
    else if (!colors) found.push("unreadable");
  }
  return found;
}

/** Smaller squares than this, in millimeters on paper, are a gamble for a cheap camera. */
export const SMALLEST_SQUARE = 0.5;

/** The width of one square of a code as it will be printed, in millimeters. */
export function printedSquare(page: Page, code: CodeLook): number {
  const spot = page.spots.find((spot) => spot.from === CODE_SPOT);
  if (!spot) return 0;
  // The empty border of 4 squares on each side is part of the place.
  return ((spot.w / 96) * 25.4) / (makeCode(code.text, code.logo !== null).size + 8);
}

/** A ready color close to the chosen one that cameras read, for the "Use ..." button. */
export function betterColor(color: string, ground: string): string {
  for (let share = 90; share > 0; share -= 10) {
    const darker = mix(color, share, "#000000");
    if (contrastRatio(darker, ground) >= NEEDED_CONTRAST + 1) return darker;
  }
  return "#0f1f1e";
}
