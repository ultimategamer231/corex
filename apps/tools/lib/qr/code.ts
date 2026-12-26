// The code itself, as shapes for the drawing engine.
import { encode } from "uqr";
import type { Sheet } from "../draw/layout";
import { CODE_SPOT, type Picture } from "../draw/page";
import { LINE, MOVE, CLOSE, type Path, place, rect, roundRect } from "../draw/path";

export type LogoSize = "small" | "medium" | "large";
/** Width of the logo as a share of the code's width. */
export const logoShare: Record<LogoSize, number> = { small: 0.18, medium: 0.22, large: 0.3 };

/** How much of the code a logo hides, in percent, with the free edge around it. */
export const logoCovers = (size: LogoSize) => Math.round((logoShare[size] + 0.02) ** 2 * 100);

export type Code = { size: number; path: Path };

/** Squares side by side join into one shape, so no light lines show between them. */
export function makeCode(text: string, spare: boolean): Code {
  const { data, size } = encode(text, { ecc: spare ? "H" : "M", border: 0 });
  const path: Path = [];
  data.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let end = x + 1;
      while (row[end]) end++;
      path.push(MOVE, x, y, LINE, end, y, LINE, end, y + 1, LINE, x, y + 1, CLOSE);
      x = end;
    }
  });
  return { size, path };
}

/** Whether a code can hold this text at all. With a logo it holds less. */
export function codeFits(text: string, spare: boolean): boolean {
  try {
    makeCode(text, spare);
    return true;
  } catch {
    return false;
  }
}

export type CodeLook = {
  text: string;
  color: string;
  ground: string;
  logo: Picture | null;
  logoSize: LogoSize;
};

/** Empty squares that must stay around a code, so that cameras find it. */
const QUIET = 4;

/**
 * Draws the code inside a square of `size`. The quiet edge is part of the square, unless
 * the place around it is empty anyway and `edge` says how much of it to draw.
 */
export function drawCode(
  sheet: Sheet,
  look: CodeLook,
  x: number,
  y: number,
  size: number,
  edge = QUIET,
) {
  const code = makeCode(look.text, look.logo !== null);
  const unit = size / (code.size + 2 * edge);
  // Known to the check, which looks at the code and not at the whole poster.
  sheet.spots.push({ from: CODE_SPOT, x, y, w: size, h: size });
  const [left, top, wide] = [x + edge * unit, y + edge * unit, code.size * unit];
  sheet.fill(rect(x, y, size, size), look.ground);
  sheet.fill(place(code.path, left, top, unit), look.color);
  if (!look.logo) return;
  const box = wide * logoShare[look.logoSize];
  const free = wide * 0.01;
  const middle = [left + wide / 2, top + wide / 2] as const;
  const scale = Math.min(box / look.logo.width, box / look.logo.height);
  const [w, h] = [look.logo.width * scale, look.logo.height * scale];
  // The free place follows the logo's own form: a wide logo hides less than a square one.
  sheet.fill(
    roundRect(middle[0] - w / 2 - free, middle[1] - h / 2 - free, w + 2 * free, h + 2 * free, unit),
    look.ground,
  );
  sheet.items.push({
    kind: "image",
    x: middle[0] - w / 2,
    y: middle[1] - h / 2,
    w,
    h,
    picture: look.logo,
  });
}
