// The 8 looks of the A4 poster and the table card. Texts can have any length, so the code
// takes the room they leave, and is never smaller than a phone can read from a table.
import type { PosterBox, PosterLook } from "@/content/posters";
import { darkEnough, inkOn, mix } from "../draw/color";
import {
  type Block,
  centered,
  type Child,
  fit,
  picture,
  rich,
  row,
  Sheet,
  sideways,
  stack,
} from "../draw/layout";
import { drawMark } from "../draw/mark";
import { A4, type Page, type Picture } from "../draw/page";
import { circle, MOVE, LINE, rect, roundRect } from "../draw/path";
import type { LetterReport } from "../draw/text";
import { type CodeLook, drawCode, makeCode } from "./code";
import type { PosterTexts } from "./poster-words";

export type Poster = {
  look: PosterLook;
  code: CodeLook;
  photo: Picture | null;
  texts: PosterTexts;
};

const INK = "#10241a";
const GRAY = "#5b6b6a";
/** The warm yellow of "Half and half", unless the person chose a background. */
const YELLOW = "#f2c94c";

type Place = {
  sheet: Sheet;
  /** Left and top corner, width and height of the poster or card. */
  x: number;
  y: number;
  w: number;
  h: number;
  card: boolean;
  /** Measures are written for A4 with 794 points; a card is half as large. */
  u: (size: number) => number;
};

/** One poster or card at a place of the sheet. */
function drawPoster(poster: Poster, place: Place, mark: boolean) {
  const { sheet, x, y, w, h, card, u } = place;
  const { look, code, texts, photo } = poster;
  const { color, ground, logo } = code;
  /** The first measure is for the poster, the second one for the card. */
  const of = (a: number, b: number) => u(card ? b : a);
  const paper =
    look === "bold" ? color : ["clean", "stripe", "big"].includes(look) ? ground : "#ffffff";
  const ink = look === "bold" ? inkOn(color) : darkEnough(INK, 7, paper);
  const bottom = y + h - u(card ? 60 : 64);
  const edge = u(card ? 48 : 56);
  sheet.fill(rect(x, y, w, h), paper);

  const say = (
    box: PosterBox,
    size: number,
    options: {
      color?: string;
      lines?: number;
      align?: "left" | "center";
      loud?: boolean;
      heavy?: boolean;
    } = {},
  ) => {
    const { color: own = ink, lines = 2, align = "center", loud = false, heavy = false } = options;
    return fit(texts[box], {
      face: loud ? "display-800" : heavy ? "sans-700" : "sans-400",
      size: u(size),
      smallest: u(card ? 20 : 15),
      lines,
      color: own,
      align,
      ...(loud ? { track: -0.035, lead: 1.02 } : { lead: 1.35 }),
      from: box,
    });
  };
  const title = (size: number, own: string, align?: "left") =>
    say("words", size, { color: own, lines: 3, align, loud: true });

  /** Logo and name side by side. On a colored page the logo stands on white. */
  const brand = (size: number, own = ink, tile = false): Block | null => {
    const side = u(size * 1.9);
    const mark = picture(logo, tile ? side * 0.8 : side, tile ? side * 0.8 : side);
    return centered(
      row(
        [
          mark && {
            block: tile ? onTile(mark, side) : mark,
            w: tile ? side : "auto",
          },
          texts.business.trim()
            ? { block: say("business", size, { color: own, align: "left", loud: true }), w: "auto" }
            : null,
        ],
        { gap: u(size * 0.45), align: "middle" },
      ),
    );
  };
  const codeBlock = (
    size: number,
    frame: { pad?: number; border?: number; radius?: number; fill?: string } = {},
  ): Block => {
    const { pad = 0, border = 0, radius = 0, fill } = frame;
    const around = u(pad + border);
    return {
      natural: () => size,
      height: () => size,
      draw(on, left, top) {
        if (fill) on.fill(roundRect(left, top, size, size, u(radius)), fill);
        if (border)
          on.stroke(
            roundRect(
              left + u(border) / 2,
              top + u(border) / 2,
              size - u(border),
              size - u(border),
              u(radius) - u(border) / 2,
            ),
            color,
            u(border),
          );
        drawCode(on, code, left + around, top + around, size - 2 * around);
      },
    };
  };

  /**
   * Texts above, the code, texts below. The code takes the room that is left, up to `most`;
   * what is still free goes above and below, a little more below.
   */
  const column = (
    above: [Child, number][],
    most: number,
    make: (size: number) => Block,
    below: [Child, number][],
    area: { x?: number; w?: number; top?: number; left?: boolean } = {},
  ) => {
    const { x: left = x + edge, w: wide = w - 2 * edge, top = y + edge } = area;
    const real = (list: [Child, number][]) =>
      list.flatMap(([block, gap]) => (block ? [{ block, gap: u(gap) }] : []));
    const [up, low] = [real(above), real(below)];
    const total = (list: { block: Block; gap: number }[]) =>
      list.reduce((sum, { block, gap }) => sum + block.height(wide, sheet.report) + gap, 0);
    const texts = total(up) + total(low);
    const size = Math.max(u(260), Math.min(u(most), wide, bottom - top - texts));
    let at = top + Math.max(0, (bottom - top - texts - size) * 0.38);
    for (const { block, gap } of up) at += sheet.put(block, left, at, wide) + gap;
    // At the left edge the squares line up with the text; their empty border goes outside.
    const border = (size * 4) / (makeCode(code.text, code.logo !== null).size + 8);
    const start = area.left ? left - Math.min(border, u(card ? 28 : 54)) : left + (wide - size) / 2;
    sheet.put(make(size), start, at, size);
    at += size;
    for (const { block, gap } of low) {
      at += gap;
      at += sheet.put(block, left, at, wide);
    }
  };

  const help = card ? null : say("help", 23, { lines: 4 });
  const narrow = (block: Child, wide: number): Block | null =>
    block
      ? {
          natural: (report) => Math.min(wide, block.natural(report)),
          height: (room, report) => block.height(Math.min(wide, room), report),
          draw: (on, left, top, room, high) => {
            const own = Math.min(wide, room);
            on.put(block, left + (room - own) / 2, top, own, high);
          },
        }
      : null;
  const line = (size: number, own = ink, align?: "left") =>
    say("line", size, { color: own, heavy: true, align });

  switch (look) {
    case "framed":
      column(
        [
          [brand(card ? 40 : 34), card ? 30 : 34],
          [title(card ? 66 : 78, color), card ? 34 : 34],
        ],
        card ? 640 : 520,
        (size) => codeBlock(size, { border: 10, pad: 6, radius: 34, fill: ground }),
        [
          [narrow(help, u(520)), 30],
          [line(card ? 30 : 27), card ? 30 : 16],
        ],
      );
      break;

    case "clean": {
      const parts = [texts.business.trim(), texts.line.trim()];
      const both = rich(
        [
          { text: parts[0] ?? "", from: "business" },
          { text: parts[0] && parts[1] ? ", " : "", from: "fixed:between" },
          { text: parts[1] ?? "", from: "line" },
        ],
        { face: "sans-400", size: of(25, 29), color: ink, lead: 1.35, align: "center" },
      );
      column([], card ? 660 : 640, (size) => codeBlock(size), [
        [title(card ? 72 : 82, darkEnough(color, 4.5, paper)), 26],
        [both, 18],
      ]);
      break;
    }

    case "bold":
      column(
        [
          [brand(card ? 40 : 34, ink, true), card ? 30 : 38],
          [title(card ? 70 : 88, ink), card ? 36 : 44],
        ],
        card ? 620 : 510,
        (size) => codeBlock(size, { pad: 14, radius: 36, fill: ground }),
        [
          [narrow(help, u(520)), 30],
          [line(card ? 30 : 27), card ? 32 : 18],
        ],
      );
      break;

    case "photo": {
      const high = Math.round(h * (card ? 0.4 : 0.44));
      if (photo) sheet.put(picture(photo, w, high, { cover: true }), x, y, w);
      else {
        // Without a photo the place shows the business itself, so the poster is still whole.
        sheet.fill(rect(x, y, w, high), color);
        const own = brand(of(54, 54) / u(1), inkOn(color), true);
        const tall = own?.height(w - 2 * edge, sheet.report) ?? 0;
        sheet.put(own, x + edge, y + (high - tall) / 2, w - 2 * edge);
      }
      const name = photo ? brand(card ? 34 : 30) : null;
      const side = u(card ? 40 : 56);
      const room = w - 2 * side;
      const foot = name ? name.height(room, sheet.report) + u(34) : 0;
      const free = bottom - (y + high) - foot - u(40);
      const size = Math.min(u(card ? 380 : 350), free);
      const words = stack(
        u(18),
        title(62, color, "left"),
        card ? null : say("help", 22, { lines: 5, align: "left" }),
        line(card ? 27 : 22, ink, "left"),
      );
      const beside = room - size - u(36);
      const tall = words?.height(beside, sheet.report) ?? 0;
      const block = Math.max(size, tall);
      const top = y + high + u(40) + Math.max(0, (free - block) * 0.4);
      sheet.put(
        codeBlock(size, { border: 6, pad: 4, radius: 18, fill: ground }),
        x + side,
        top + (block - size) / 2,
        size,
      );
      sheet.put(words, x + side + size + u(36), top + Math.max(0, (block - tall) / 2), beside);
      if (name) sheet.put(name, x + side, bottom - foot + u(24), room);
      break;
    }

    case "steps": {
      const step = (box: PosterBox, n: string) =>
        texts[box].trim()
          ? {
              block: stack(
                u(12),
                {
                  natural: () => u(62),
                  height: () => u(62),
                  draw(on: Sheet, left: number, top: number, wide: number) {
                    const [cx, cy] = [left + wide / 2, top + u(31)];
                    on.fill(circle(cx, cy, u(31)), color);
                    const number = rich([{ text: n, from: "fixed:number" }], {
                      face: "display-800",
                      size: u(30),
                      lead: 1,
                      color: inkOn(color),
                      align: "center",
                    });
                    on.put(number, left, cy - u(15), wide);
                  },
                },
                say(box, card ? 24 : 21, { lines: 3, heavy: true }),
              ),
              w: { fr: 1 },
            }
          : null;
      const boxes = (["step1", "step2", "step3"] as const).filter((box) => texts[box].trim());
      column(
        [
          [brand(card ? 38 : 32), card ? 26 : 28],
          [title(card ? 62 : 76, color), card ? 30 : 34],
        ],
        card ? 560 : 520,
        (size) => codeBlock(size, { border: 8, pad: 5, radius: 30, fill: ground }),
        [
          [
            row(
              boxes.map((box, i) => step(box, String(i + 1))),
              { gap: u(20) },
            ),
            card ? 30 : 44,
          ],
        ],
      );
      break;
    }

    case "half": {
      const band = ground === "#ffffff" ? YELLOW : ground;
      const dark = darkEnough(INK, 7, band);
      const own = brand(card ? 38 : 34, dark);
      const words = title(card ? 74 : 92, darkEnough(color, 4.5, band));
      const wide = w - 2 * edge;
      const heads =
        (own ? own.height(wide, sheet.report) + u(34) : 0) +
        (words ? words.height(wide, sheet.report) + u(40) : 0);
      const [lines, note] = [line(card ? 32 : 30), narrow(help, u(520))];
      const feet = [lines, note].reduce(
        (sum, block) => sum + (block ? block.height(wide, sheet.report) + u(20) : 0),
        0,
      );
      const size = Math.max(
        u(260),
        Math.min(u(card ? 560 : 500), bottom - y - edge - heads - feet - u(16)),
      );
      // The yellow part ends at a third of the code's box.
      const high = Math.max(h * 0.4, edge + heads + size * 0.32);
      sheet.fill(rect(x, y, w, high), band);
      let at = y + edge + (high - edge - heads - size * 0.32);
      if (own) at += sheet.put(own, x + edge, at, wide) + u(34);
      if (words) at += sheet.put(words, x + edge, at, wide) + u(40);
      const left = x + (w - size) / 2;
      const box = { ...code, ground: "#ffffff" };
      sheet.fill(roundRect(left - u(2), at - u(1), size + u(4), size + u(6), u(32)), mix(INK, 22));
      sheet.fill(roundRect(left, at, size, size, u(30)), "#ffffff");
      drawCode(sheet, box, left + u(8), at + u(8), size - u(16));
      at += size + u(8);
      for (const block of [lines, note])
        if (block) at += u(20) + sheet.put(block, x + edge, at + u(20), wide);
      break;
    }

    case "stripe": {
      const band = u(card ? 120 : 150);
      sheet.fill(rect(x, y, band, h), color);
      const name = sideways(
        fit(texts.business, {
          face: "display-800",
          size: u(card ? 56 : 66),
          smallest: u(20),
          lines: 1,
          track: -0.03,
          lead: 1.1,
          color: inkOn(color),
          from: "business",
        }),
      );
      if (name) {
        const long = Math.min(h - 2 * edge, name.height(band, sheet.report));
        sheet.put(name, x, y + (h - long) / 2, band, long);
      }
      const left = x + band + u(card ? 30 : 56);
      column(
        [[title(card ? 64 : 84, darkEnough(color, 4.5, paper), "left"), card ? 26 : 30]],
        card ? 590 : 540,
        (size) => codeBlock(size),
        [
          [card ? null : say("help", 24, { lines: 4, align: "left" }), 26],
          [line(card ? 30 : 27, ink, "left"), card ? 24 : 16],
        ],
        { x: left, w: x + w - u(card ? 30 : 50) - left, left: true },
      );
      break;
    }

    case "big": {
      const side = u(card ? 44 : 54);
      const wide = w - 2 * side;
      const words = say("big", card ? 142 : 150, {
        color: darkEnough(color, 4.5, paper),
        lines: 3,
        align: "left",
        loud: true,
      });
      const top = y + edge;
      const high = words?.height(wide, sheet.report) ?? 0;
      const size = Math.min(u(card ? 420 : 430), bottom - top - high - u(40), wide * 0.64);
      const down = Math.max(0, (bottom - top - high - size - u(40)) * 0.3);
      sheet.put(words, x + side, top + down, wide);
      const beside = wide - size - u(20);
      const own = stack(
        u(14),
        picture(logo, Math.min(beside, u(150)), u(84), { at: "left" }),
        say("business", card ? 36 : 34, { align: "left", loud: true, lines: 4 }),
        line(card ? 25 : 21, ink, "left"),
      );
      const last = bottom - down * 0.5;
      sheet.put(codeBlock(size), x + w - side - size, last - size, size);
      const tall = own?.height(beside, sheet.report) ?? 0;
      sheet.put(own, x + side, last - tall - size * 0.08, beside);
      break;
    }
  }

  if (mark)
    drawMark(sheet, {
      x: look === "stripe" ? x + u(card ? 120 : 150) : x,
      w: look === "stripe" ? w - u(card ? 120 : 150) : w,
      end: y + h,
      bottom: u(card ? 26 : 24),
      size: u(card ? 20 : 14),
      color: look === "bold" ? ink : darkEnough(GRAY, 4.5, paper),
    });
}

/** A picture in the middle of a white tile with round corners. */
function onTile(block: Block, side: number): Block {
  return {
    natural: () => side,
    height: () => side,
    draw(on, x, y) {
      on.fill(roundRect(x, y, side, side, side * 0.22), "#ffffff");
      const wide = Math.min(side, block.natural(on.report));
      const high = block.height(wide, on.report);
      on.put(block, x + (side - wide) / 2, y + (side - high) / 2, wide, high);
    },
  };
}

export function posterPage(poster: Poster, mark: boolean, report: LetterReport): Page {
  const sheet = new Sheet(A4.w, A4.h, report);
  drawPoster(
    poster,
    { sheet, x: 0, y: 0, w: A4.w, h: A4.h, card: false, u: (n) => (n * A4.w) / 794 },
    mark,
  );
  return sheet.page();
}

const half = { w: A4.w / 2, h: A4.h / 2 };
const small = (n: number) => (n * half.w) / 794;

/** One card alone, for the preview and the check. */
export function cardPage(poster: Poster, mark: boolean, report: LetterReport): Page {
  const sheet = new Sheet(half.w, half.h, report);
  drawPoster(poster, { sheet, x: 0, y: 0, ...half, card: true, u: small }, mark);
  return sheet.page();
}

/** Four cards on one A4 page, with thin lines for the scissors. */
export function cardsPage(poster: Poster, mark: boolean, report: LetterReport): Page {
  const sheet = new Sheet(A4.w, A4.h, report);
  for (const [x, y] of [
    [0, 0],
    [half.w, 0],
    [0, half.h],
    [half.w, half.h],
  ] as const)
    drawPoster(poster, { sheet, x, y, ...half, card: true, u: small }, mark);
  const dash = { dash: [5, 4] };
  // On a colored page a gray line would be hard to see.
  const line = poster.look === "bold" ? "#ffffff" : "#8a9998";
  sheet.stroke([MOVE, half.w, 0, LINE, half.w, A4.h], line, 0.8, dash);
  sheet.stroke([MOVE, 0, half.h, LINE, A4.w, half.h], line, 0.8, dash);
  return sheet.page();
}
