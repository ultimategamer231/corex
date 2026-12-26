import { darkEnough } from "../draw/color";
import { drawMark } from "../draw/mark";
import { box, centered, Sheet, text } from "../draw/layout";
import type { Page } from "../draw/page";
import type { LetterReport } from "../draw/text";
import { type CodeLook, drawCode, makeCode } from "./code";

/** The picture file: the code, its words, and the Corex line in its own strip below. */
export function qrPicture(
  look: CodeLook,
  words: string,
  mark: boolean,
  report: LetterReport,
): Page {
  const width = 520;
  const line = centered(
    text(words, {
      face: "display-800",
      size: 34,
      color: look.color,
      track: -0.03,
      lead: 1.12,
      align: "center",
      from: "words",
    }),
  );
  const under = box(line, { pad: [0, 24] });
  const room = under ? under.height(width, report) + 8 : 0;
  // The code's own quiet edge is the room around it.
  const height = width + room + (mark ? (room ? 48 : 34) : room ? 20 : 0);
  const sheet = new Sheet(width, height, report);
  sheet.fill([0, 0, 0, 1, width, 0, 1, width, height, 1, 0, height, 4], look.ground);
  drawCode(sheet, look, 0, 0, width);
  sheet.put(under, 0, width - 8, width);
  if (mark)
    drawMark(sheet, {
      bottom: 14,
      size: 15,
      color: darkEnough("#5b6b6a", 4.5, look.ground),
    });
  return sheet.page();
}

/** Only the code, for the small preview while typing. */
export function codeOnly(look: CodeLook, report: LetterReport): Page {
  const sheet = new Sheet(100, 100, report);
  drawCode(sheet, look, 0, 0, 100, 2);
  return sheet.page();
}

/**
 * The width of the picture file: at least `wish`, and a whole number of points for every
 * square, which makes the edges sharp and the file small.
 */
export function sharpWidth(look: CodeLook, wish: number): number {
  const squares = makeCode(look.text, look.logo !== null).size + 8;
  return Math.ceil(wish / squares) * squares;
}
