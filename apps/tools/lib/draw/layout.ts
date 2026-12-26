// A small set of blocks from which every look is built: text, stacks, rows, boxes. Widths
// go down, heights come up, as on a web page.
import type { Item, Page, Picture, Spot } from "./page";
import { type Path, place, rect, roundRect } from "./path";
import {
  breakLines,
  cleanText,
  type LetterReport,
  letterReport,
  type Line,
  type Span,
  type TextStyle,
  wordsOf,
} from "./text";
import { fontOf } from "./fonts";

export type Block = {
  /** The width it takes when there is room for all of it. */
  natural(report: LetterReport): number;
  height(w: number, report: LetterReport): number;
  draw(on: Sheet, x: number, y: number, w: number, h: number): void;
  /** Distance from its top to the baseline of its first line, to line blocks up. */
  base?(w: number, report: LetterReport): number;
};

export type Child = Block | null | undefined | false;
const real = (children: Child[]) => children.filter((c): c is Block => Boolean(c));

/** What is drawn so far on one page. */
export class Sheet {
  readonly items: Item[] = [];
  readonly spots: Spot[] = [];
  constructor(
    readonly w: number,
    readonly h: number,
    readonly report: LetterReport,
  ) {}
  fill(path: Path, color: string) {
    this.items.push({ kind: "fill", path, color });
  }
  stroke(
    path: Path,
    color: string,
    width: number,
    extra: { dash?: number[]; round?: boolean } = {},
  ) {
    this.items.push({ kind: "stroke", path, color, width, ...extra });
  }
  put(block: Child, x: number, y: number, w: number, h?: number): number {
    if (!block) return 0;
    const height = h ?? block.height(w, this.report);
    block.draw(this, x, y, w, height);
    return height;
  }
  page(): Page {
    return { w: this.w, h: this.h, items: this.items, spots: this.spots };
  }
}

export type TextOptions = TextStyle & {
  /** Height of a line, as a share of the size. */
  lead?: number;
  align?: "left" | "center" | "right";
  /** Where the words come from: see Item. */
  from: string;
};

/** Text of one style. Empty text takes no room at all. */
export function text(value: string, options: TextOptions): Block | null {
  return value.trim() ? rich([{ text: value, from: options.from }], options) : null;
}

/** A sentence of several styles, such as a bold title followed by a school. */
export function rich(
  parts: ({ text: string; from: string } & Partial<TextStyle>)[],
  options: Omit<TextOptions, "from">,
): Block | null {
  const spans: Span[] = parts
    .filter((part) => part.text !== "")
    .map(({ text: words, from, ...style }) => ({
      text: words,
      from,
      style: {
        face: options.face,
        size: options.size,
        color: options.color,
        track: options.track,
        tab: options.tab,
        ...style,
      },
    }));
  if (spans.length === 0) return null;
  const { lead = 1.5, align = "left", size, face } = options;
  const step = size * lead;
  const cache = new Map<number, Line[]>();
  const linesAt = (w: number, report: LetterReport) => {
    const known = cache.get(w);
    if (known) return known;
    const trial = letterReport();
    const lines = breakLines(spans, w, trial);
    trial.wanted.forEach((file) => report.wanted.add(file));
    trial.missing.forEach((sign) => report.missing.add(sign));
    // Without its letters a text has no size yet, so the next drawing measures again.
    if (trial.wanted.size === 0) cache.set(w, lines);
    return lines;
  };
  const baseline = () => {
    const font = fontOf(face);
    if (!font) return step * 0.75;
    const [up, down] = [(font.ascent / font.em) * size, (font.descent / font.em) * size];
    return (step - up - down) / 2 + up;
  };
  return {
    natural: (report) => Math.max(...linesAt(Infinity, report).map((line) => line.width)),
    height: (w, report) => linesAt(w, report).length * step,
    base: baseline,
    draw(on, x, y, w) {
      linesAt(w, on.report).forEach((line, i) => {
        const left = align === "left" ? x : x + (w - line.width) / (align === "center" ? 2 : 1);
        for (const part of line.parts) {
          on.items.push({
            kind: "text",
            x: left + part.x,
            y: y + i * step + baseline(),
            text: part.text,
            shaped: part.shaped,
            style: part.style,
            from: part.from,
          });
          on.spots.push({
            from: part.from,
            x: left + part.x,
            y: y + i * step,
            w: part.shaped.width,
            h: step,
          });
        }
      });
    },
  };
}

/**
 * Text that gets smaller until it takes at most `lines` lines and no word is cut, for titles
 * and names of any length. It never gets smaller than `smallest`. The lines get about the
 * same length, so that no single word is left alone on the last one.
 */
export function fit(
  value: string,
  options: TextOptions & { smallest: number; lines: number },
): Block | null {
  const { smallest, lines, size, lead = 1.5 } = options;
  if (!value.trim()) return null;
  const words = wordsOf(cleanText(value)).filter((word) => word.trim());
  type Fitted = { block: Block; wide: number };
  const cache = new Map<number, Fitted>();
  /** The smallest width with the same number of lines, words kept whole. */
  const even = (block: Block, w: number, report: LetterReport, widest: number): number => {
    const height = block.height(w, report);
    if (height < size * lead * 0.5 || w === Infinity) return w;
    let [low, high] = [Math.min(widest, w), w];
    while (high - low > 1) {
      const middle = (low + high) / 2;
      if (block.height(middle, report) > height + 0.01) low = middle;
      else high = middle;
    }
    return high;
  };
  const at = (w: number, report: LetterReport): Fitted => {
    const known = cache.get(w);
    if (known) return known;
    for (let now = size; ; now = Math.max(smallest, now * 0.95)) {
      const block = text(value, { ...options, size: now }) ?? space(0);
      const trial = letterReport();
      const widest = Math.max(
        0,
        ...words.map((word) => text(word, { ...options, size: now })?.natural(trial) ?? 0),
      );
      const fits = widest <= w + 0.01 && block.height(w, trial) <= lines * now * lead + 0.01;
      if (!fits && now > smallest && trial.wanted.size === 0) continue;
      trial.wanted.forEach((file) => report.wanted.add(file));
      trial.missing.forEach((sign) => report.missing.add(sign));
      const found = { block, wide: trial.wanted.size === 0 ? even(block, w, trial, widest) : w };
      if (trial.wanted.size === 0) cache.set(w, found);
      return found;
    }
  };
  return {
    natural: (report) => at(Infinity, report).block.natural(report),
    height: (w, report) => {
      const { block, wide } = at(w, report);
      return block.height(wide, report);
    },
    base: (w, report) => at(w, report).block.base?.(w, report) ?? 0,
    draw(on, x, y, w, h) {
      const { block, wide } = at(w, on.report);
      const { align = "left" } = options;
      const room = align === "left" ? 0 : (w - wide) / (align === "center" ? 2 : 1);
      block.draw(on, x + room, y, wide, h);
    },
  };
}

/** The same text as single lines, so that a long one can go on over the next page. */
export function textLines(block: Block, w: number, report: LetterReport): Block[] {
  const sheet = new Sheet(w, 0, report);
  const height = block.height(w, report);
  block.draw(sheet, 0, 0, w, height);
  const rows = new Map<number, { items: Item[]; spots: Spot[] }>();
  sheet.items.forEach((item, i) => {
    const spot = sheet.spots[i];
    if (item.kind !== "text" || !spot) return;
    const row = rows.get(spot.y) ?? { items: [], spots: [] };
    row.items.push(item);
    row.spots.push(spot);
    rows.set(spot.y, row);
  });
  const step = sheet.spots[0]?.h ?? 0;
  const tops = Array.from({ length: Math.round(height / (step || 1)) }, (_, i) => i * step);
  return tops.map((top) => {
    const row = [...rows].find(([y]) => Math.abs(y - top) < 0.01)?.[1];
    return {
      natural: () => w,
      height: () => step,
      base: () => block.base?.(w, report) ?? 0,
      draw(on, x, y) {
        for (const item of row?.items ?? [])
          if (item.kind === "text") on.items.push({ ...item, x: item.x + x, y: item.y - top + y });
        for (const spot of row?.spots ?? []) on.spots.push({ ...spot, x: spot.x + x, y });
      },
    };
  });
}

/** Blocks under each other. */
export function stack(gap: number, ...children: Child[]): Block | null {
  const blocks = real(children);
  if (blocks.length === 0) return null;
  return {
    natural: (report) => Math.max(...blocks.map((b) => b.natural(report))),
    height: (w, report) =>
      blocks.reduce((sum, b) => sum + b.height(w, report), gap * (blocks.length - 1)),
    base: (w, report) => blocks[0]?.base?.(w, report) ?? 0,
    draw(on, x, y, w) {
      for (const block of blocks) y += on.put(block, x, y, w) + gap;
    },
  };
}

/** A fixed width, a share of what is left (`fr`), or what the block itself needs. */
export type Width = number | { fr: number } | "auto";
export type Cell = { block: Block | null; w: Width };

/** Blocks side by side. */
export function row(
  cells: (Cell | null | false)[],
  options: { gap?: number; align?: "top" | "middle" | "bottom" | "baseline" | "stretch" } = {},
): Block | null {
  const kept = cells.filter((c): c is Cell => Boolean(c));
  if (kept.every((cell) => !cell.block)) return null;
  const { gap = 0, align = "top" } = options;
  const widths = (w: number, report: LetterReport): number[] => {
    let left = w - gap * (kept.length - 1);
    const sizes = kept.map(({ block, w: width }) => {
      if (typeof width !== "number" && width !== "auto") return 0;
      const size = width === "auto" ? (block ? block.natural(report) : 0) : width;
      const got = Math.max(0, Math.min(size, left));
      left -= got;
      return got;
    });
    const shares = kept.reduce((sum, c) => sum + (typeof c.w === "object" ? c.w.fr : 0), 0);
    return kept.map((cell, i) =>
      typeof cell.w === "object" ? (Math.max(0, left) * cell.w.fr) / shares : (sizes[i] ?? 0),
    );
  };
  const bases = (sizes: number[], report: LetterReport) =>
    kept.map(({ block }, i) =>
      align === "baseline" ? (block?.base?.(sizes[i] ?? 0, report) ?? 0) : 0,
    );
  const measure = (w: number, report: LetterReport) => {
    const sizes = widths(w, report);
    const first = bases(sizes, report);
    const deepest = Math.max(...first);
    const heights = kept.map(({ block }, i) => block?.height(sizes[i] ?? 0, report) ?? 0);
    const height = Math.max(...heights.map((h, i) => h + deepest - (first[i] ?? 0)));
    return { sizes, first, deepest, heights, height };
  };
  return {
    natural: (report) =>
      kept.reduce(
        (sum, { block, w }) =>
          sum + (typeof w === "number" ? w : block ? block.natural(report) : 0),
        gap * (kept.length - 1),
      ),
    height: (w, report) => measure(w, report).height,
    base: (w, report) => {
      const { deepest, sizes } = measure(w, report);
      return align === "baseline" ? deepest : (kept[0]?.block?.base?.(sizes[0] ?? 0, report) ?? 0);
    },
    draw(on, x, y, w, h) {
      const { sizes, first, deepest, heights } = measure(w, on.report);
      kept.forEach(({ block }, i) => {
        const [size, height] = [sizes[i] ?? 0, heights[i] ?? 0];
        const down = {
          top: 0,
          stretch: 0,
          middle: (h - height) / 2,
          bottom: h - height,
          baseline: deepest - (first[i] ?? 0),
        }[align];
        on.put(block, x, y + down, size, align === "stretch" ? h : height);
        x += size + gap;
      });
    },
  };
}

/** Blocks beside each other, as many in each row as fit. Every row can go to a new page. */
export function wrap(blocks: Child[], w: number, gap: number, report: LetterReport): Block[] {
  const rows: { cells: Cell[]; used: number }[] = [];
  for (const block of real(blocks)) {
    const own = Math.min(w, block.natural(report) + 0.01);
    const last = rows.at(-1);
    if (last && last.used + gap + own <= w) {
      last.cells.push({ block, w: own });
      last.used += gap + own;
    } else rows.push({ cells: [{ block, w: own }], used: own });
  }
  return real(rows.map(({ cells }) => row(cells, { gap, align: "stretch" })));
}

type Edges = number | [number, number] | [number, number, number, number];
const edges = (e: Edges = 0): [number, number, number, number] =>
  typeof e === "number" ? [e, e, e, e] : e.length === 2 ? [e[0], e[1], e[0], e[1]] : e;

export type BoxOptions = {
  /** All sides; up and down, then sides; or top, right, bottom, left. */
  pad?: Edges;
  fill?: string;
  border?: { color: string; width: number };
  /** Lines on single sides. */
  top?: { color: string; width: number };
  bottom?: { color: string; width: number };
  radius?: number | [number, number, number, number];
};

/** Room, a color and a line around a block. */
export function box(child: Child, options: BoxOptions): Block | null {
  if (!child) return null;
  const [top, right, bottom, left] = edges(options.pad);
  const [up, low] = [top + (options.top?.width ?? 0), bottom + (options.bottom?.width ?? 0)];
  return {
    natural: (report) => child.natural(report) + left + right,
    height: (w, report) => child.height(Math.max(0, w - left - right), report) + up + low,
    base: (w, report) => up + (child.base?.(w - left - right, report) ?? 0),
    draw(on, x, y, w, h) {
      const { fill, border, radius = 0 } = options;
      if (fill) on.fill(roundRect(x, y, w, h, radius), fill);
      if (border) {
        const half = border.width / 2;
        const inner = typeof radius === "number" ? Math.max(0, radius - half) : radius;
        on.stroke(
          roundRect(x + half, y + half, w - border.width, h - border.width, inner),
          border.color,
          border.width,
        );
      }
      if (options.top) on.fill(rect(x, y, w, options.top.width), options.top.color);
      if (options.bottom)
        on.fill(
          rect(x, y + h - options.bottom.width, w, options.bottom.width),
          options.bottom.color,
        );
      on.put(child, x + left, y + up, Math.max(0, w - left - right), h - up - low);
    },
  };
}

export const space = (h: number, w = 0): Block => ({
  natural: () => w,
  height: () => h,
  draw: () => undefined,
});

export const rule = (color: string, width = 1): Block => ({
  natural: () => 0,
  height: () => width,
  draw: (on, x, y, w) => on.fill(rect(x, y, w, width), color),
});

/** A drawing of a fixed size, made for the unit square of `size`. */
export function art(size: number, draw: (on: Sheet, x: number, y: number) => void): Block {
  return { natural: () => size, height: () => size, draw: (on, x, y) => draw(on, x, y) };
}

/** A filled shape drawn in a square of `units`, shown at `size`. */
export const glyph = (path: Path, units: number, size: number, color: string): Block =>
  art(size, (on, x, y) => on.fill(place(path, x, y, size / units), color));

/** A picture inside w by h, whole and never stretched. `cover` fills the place and cuts. */
export function picture(
  image: Picture | null | undefined,
  w: number,
  h: number,
  options: { radius?: number; cover?: boolean; at?: "left" | "center" | "right" } = {},
): Block | null {
  if (!image) return null;
  const { radius = 0, cover = false, at = "center" } = options;
  const scale = (cover ? Math.max : Math.min)(w / image.width, h / image.height);
  const [iw, ih] = [image.width * scale, image.height * scale];
  // The block is as wide as the picture, so that text beside a slim logo stands close.
  const width = cover ? w : iw;
  return {
    natural: () => width,
    height: () => (cover ? h : ih),
    draw(on, x, y, given) {
      const room = given - width;
      x += at === "center" ? room / 2 : at === "right" ? room : 0;
      on.items.push({
        kind: "image",
        x: x - (iw - width) / 2,
        y: y - (ih - (cover ? h : ih)) / 2,
        w: iw,
        h: ih,
        picture: image,
        ...(cover || radius ? { clip: roundRect(x, y, width, cover ? h : ih, radius) } : {}),
      });
    },
  };
}

export const centered = (child: Child): Block | null =>
  child
    ? {
        natural: (report) => child.natural(report),
        height: (w, report) => child.height(Math.min(w, child.natural(report)), report),
        draw(on, x, y, w, h) {
          const own = Math.min(w, child.natural(on.report));
          on.put(child, x + (w - own) / 2, y, own, h);
        },
      }
    : null;

/** Everything in a block smaller by the same share, with the width that is won. */
export function smaller(child: Block, share: number): Block {
  return {
    natural: (report) => child.natural(report) * share,
    height: (w, report) => child.height(w / share, report) * share,
    base: (w, report) => (child.base?.(w / share, report) ?? 0) * share,
    draw(on, x, y, w, h) {
      const large = new Sheet(w / share, h / share, on.report);
      child.draw(large, 0, 0, w / share, h / share);
      for (const item of large.items) {
        if (item.kind === "text") {
          const { runs, width } = item.shaped;
          on.items.push({
            ...item,
            x: x + item.x * share,
            y: y + item.y * share,
            style: { ...item.style, size: item.style.size * share },
            shaped: {
              runs: runs.map((run) => ({ ...run, xs: run.xs.map((at) => at * share) })),
              width: width * share,
            },
          });
        } else if (item.kind === "image")
          on.items.push({
            ...item,
            x: x + item.x * share,
            y: y + item.y * share,
            w: item.w * share,
            h: item.h * share,
            ...(item.clip ? { clip: place(item.clip, x, y, share) } : {}),
          });
        else
          on.items.push({
            ...item,
            path: place(item.path, x, y, share),
            ...(item.kind === "stroke" ? { width: item.width * share } : {}),
          });
      }
      for (const spot of large.spots)
        on.spots.push({
          from: spot.from,
          x: x + spot.x * share,
          y: y + spot.y * share,
          w: spot.w * share,
          h: spot.h * share,
        });
    },
  };
}

/** The block as it is, or smaller when it is too high for its place. */
export function shrink(child: Block, w: number, h: number, report: LetterReport): Block {
  let share = 1;
  while (share > 0.4 && child.height(w / share, report) * share > h) share -= 0.05;
  return share === 1 ? child : smaller(child, share);
}

/** Text along the side of a page, read from below: a quarter turn against the clock. */
export function sideways(child: Child): Block | null {
  if (!child) return null;
  const lying = (h: number, report: LetterReport) => child.height(h, report);
  return {
    natural: (report) => lying(child.natural(report), report),
    height: (_, report) => child.natural(report),
    draw(on, x, y, w, h) {
      const flat = new Sheet(h, w, on.report);
      const high = lying(h, on.report);
      child.draw(flat, 0, (w - high) / 2, h, high);
      for (const item of flat.items)
        if (item.kind === "text")
          on.items.push({ ...item, x: x + item.y, y: y + h - item.x, turned: true });
      for (const spot of flat.spots)
        on.spots.push({
          from: spot.from,
          x: x + spot.y,
          y: y + h - spot.x - spot.w,
          w: spot.h,
          h: spot.w,
        });
    },
  };
}

/** A part of a document that may stand at the top of the next page. */
export type Piece = {
  block: Block | null;
  /** Room above it, left out at the top of a page. */
  gap?: number;
  /** Stays on one page with the piece after it: a title, the end of a table. */
  keep?: boolean;
  /** Drawn again when this piece starts a page: the titles of a table. */
  head?: Block | null;
};

export type Frame = { x: number; y: number; w: number; bottom: number };

/** Puts pieces on as many pages as they need. `frame` says where a page has room. */
export function flow(
  pieces: Piece[],
  frame: (page: number) => Frame,
  sheet: (page: number) => Sheet,
): { pages: number; end: number } {
  const kept = pieces.filter((piece) => piece.block);
  let page = 0;
  let room = frame(page);
  let y = room.y;
  let fresh = true;
  const heightOf = (piece: Piece, on: Sheet) => piece.block?.height(room.w, on.report) ?? 0;
  const turn = () => {
    page++;
    room = frame(page);
    y = room.y;
    fresh = true;
  };
  for (let i = 0; i < kept.length;) {
    // Everything that has to stay together, up to the first piece that may be the last.
    let last = i;
    while (kept[last]?.keep && last + 1 < kept.length) last++;
    const group = kept.slice(i, last + 1);
    const on = sheet(page);
    const first = group[0];
    const gap = first?.gap ?? 0;
    const need = group.reduce(
      (sum, piece, n) => sum + heightOf(piece, on) + (n === 0 ? 0 : (piece.gap ?? 0)),
      0,
    );
    // On a later page the head of the table comes back above its first row.
    const head = first?.head?.height(room.w, on.report) ?? 0;
    const fits = (height: number) => y + height <= room.bottom + 0.01;
    if (!fresh && !fits(gap + need)) {
      const next = frame(page + 1);
      // A group taller than a page cannot stay together anyway: fill this one first.
      const alone = first ? gap + heightOf(first, on) : 0;
      if (head + need <= next.bottom - next.y + 0.01 || !fits(alone)) turn();
    }
    // At least one piece moves on every round, so this always ends.
    const above = fresh ? (page > 0 ? head : 0) : gap;
    const now = fits(above + need) ? group : group.slice(0, 1);
    for (const piece of now) {
      const here = sheet(page);
      if (fresh) {
        if (page > 0 && piece.head) y += here.put(piece.head, room.x, y, room.w);
      } else y += piece.gap ?? 0;
      y += here.put(piece.block, room.x, y, room.w);
      fresh = false;
    }
    i += now.length;
  }
  return { pages: page + 1, end: y };
}
