// The looks of a CV. The words come from the draft; a look says where each part stands.
import type { CvSection, CvTitle } from "@/content/cv-steps";
import { darkEnough } from "../draw/color";
import type { Draw } from "../draw/drawing";
import type { Face } from "../draw/fonts";
import {
  type Block,
  box,
  type Child,
  fit,
  flow,
  type Piece,
  rich,
  row,
  Sheet,
  stack,
  text,
  textLines,
} from "../draw/layout";
import { drawMark, MARK_ROOM } from "../draw/mark";
import { A4, type Picture } from "../draw/page";
import type { LetterReport } from "../draw/text";
import { type Cv, endOf, isEmptyEntry, linesOf, shownSections, titleOf } from "./draft";

const INK = "#1b1b1f";
/** The "Black" of the ready colors, so that the look brings no second black. */
const BLACK = "#0f1f1e";
const SOFT = "#4a4a52";

type Say = {
  size?: number;
  weight?: 400 | 600 | 700 | 800;
  color?: string;
  align?: "left" | "center" | "right";
  lead?: number;
};
type Names = { value: string; from: string };

/** The color of the look, or the person's own, dark enough to be read on white (TOOL-23). */
export const wantedColor = (cv: Cv): string => cv.style.color ?? BLACK;
export const cvColor = (cv: Cv): string => darkEnough(wantedColor(cv), 4.5);

const faces: Record<NonNullable<Say["weight"]>, Face> = {
  400: "sans-400",
  600: "sans-600",
  700: "sans-700",
  800: "display-800",
};

/** `scale` makes every letter and every gap a little smaller. */
function kit(cv: Cv, scale: number) {
  const color = cvColor(cv);
  const type = ({ size = 14, weight = 400, color = INK, align, lead = 1.5 }: Say) => ({
    face: faces[weight],
    size: size * scale,
    color,
    align,
    lead,
  });
  const say = (value: string, from: string, options: Say = {}) =>
    text(value.trim(), { ...type(options), from });
  /** Several texts in one line, each with its own box, and what stands between them. */
  const joined = (parts: (Names & Partial<Say>)[], between: string, options: Say = {}) =>
    rich(
      parts
        .filter(({ value }) => value.trim())
        .flatMap(({ value, from, weight }, i) => [
          ...(i ? [{ text: between, from: "fixed:between" }] : []),
          { text: value.trim(), from, ...(weight ? { face: faces[weight] } : {}) },
        ]),
      type(options),
    );
  const contact: Names[] = (["phone", "email", "place", "link"] as const)
    .map((from) => ({ value: cv[from], from }))
    .filter(({ value }) => value.trim());
  return { color, type, say, joined, contact, gap: (size: number) => size * scale };
}
type Kit = ReturnType<typeof kit>;

/** Long texts line by line, so that they can go on over the next page. */
function lines(block: Block | null, w: number, report: LetterReport, gap = 0): Piece[] {
  if (!block) return [];
  if (block.height(w, report) < 300) return [{ block, gap }];
  return textLines(block, w, report).map((line, i) => ({ block: line, gap: i ? 0 : gap }));
}

/** Words with a date beside them. A very long date gets several lines, not the whole width. */
const dated = (words: Block | null, date: Block | null, w: number, report: LetterReport) =>
  row(
    [
      { block: words, w: { fr: 1 } },
      date && { block: date, w: Math.min(date.natural(report) + 0.01, w * 0.4) },
    ],
    { gap: 16, align: "baseline" },
  );

/** The pieces of one part, without its title. */
function partPieces(cv: Cv, part: CvSection, k: Kit, w: number, report: LetterReport): Piece[] {
  if (part === "summary") return lines(k.say(cv.summary, "summary"), w, report);
  if (part === "work" || part === "volunteer")
    return cv[part].flatMap((entry, i): Piece[] => {
      if (isEmptyEntry(entry)) return [];
      const at = `${part}:${i}`;
      const time = k.joined(
        [
          { value: entry.from, from: `${at}:from` },
          { value: endOf(entry.to), from: `${at}:to` },
        ],
        " to ",
        { size: 13, color: SOFT, align: "right" },
      );
      const top = stack(
        1,
        dated(k.say(entry.job, `${at}:job`, { size: 15.5, weight: 700 }), time, w, report),
        k.say(entry.place, `${at}:place`, { weight: 600 }),
      );
      const did = linesOf(entry.did).flatMap((line, n) => {
        const block = k.say(line, `${at}:did`);
        const dot = k.say("•", `${at}:did`);
        return lines(
          row([
            { block: dot, w: k.gap(18) },
            { block, w: { fr: 1 } },
          ]),
          w,
          report,
          n ? 0 : k.gap(5),
        );
      });
      return [{ block: top, gap: i ? k.gap(15) : 0, keep: did.length > 0 }, ...did];
    });
  if (part === "education")
    return cv.education.flatMap((entry, i): Piece[] => {
      if (isEmptyEntry(entry)) return [];
      const at = `education:${i}`;
      return [
        {
          gap: i ? k.gap(7) : 0,
          block: stack(
            0,
            dated(
              k.joined(
                [
                  { value: entry.title, from: `${at}:title`, weight: 700 },
                  { value: entry.school, from: `${at}:school` },
                ],
                ", ",
              ),
              k.say(endOf(entry.year), `${at}:year`, { size: 13, color: SOFT, align: "right" }),
              w,
              report,
            ),
            k.say(entry.more, `${at}:more`),
          ),
        },
      ];
    });
  if (part === "references")
    return cv.references.flatMap((entry, i): Piece[] => {
      const at = `references:${i}`;
      const block = k.joined(
        [
          { value: entry.name, from: `${at}:name` },
          { value: entry.about, from: `${at}:about` },
          { value: entry.contact, from: `${at}:contact` },
        ],
        ", ",
      );
      return block ? [{ block, gap: i ? k.gap(4) : 0 }] : [];
    });
  if (part === "own")
    return lines(stack(0, ...linesOf(cv.own).map((line) => k.say(line, "own"))), w, report);
  const between = part === "skills" ? ", " : "; ";
  return lines(k.say(linesOf(cv[part]).join(between), part), w, report);
}

const titled = (cv: Cv, k: Kit, title: CvTitle): Child =>
  k.say(titleOf(cv, title), `title:${title}`, { size: 17, weight: 700, color: k.color });

const BOTTOM = A4.h - MARK_ROOM - 14;
const TOP = 58;

/** Draws all pages at one size. `last`: how much of the last page is filled, from 0 to 1. */
function drawAt(cv: Cv, mark: boolean, scale: number, report: LetterReport) {
  const k = kit(cv, scale);
  const [x, w] = [68, A4.w - 136];
  const sheets: Sheet[] = [];
  const sheet = (n: number) => (sheets[n] ??= new Sheet(A4.w, A4.h, report));
  const top = stack(
    k.gap(8),
    fit(cv.name, {
      ...k.type({ size: 34, weight: 700, lead: 1.1 }),
      track: -0.02,
      from: "name",
      lines: 2,
      smallest: 16,
    }),
    k.say(cv.role, "role", { size: 17 }),
    k.joined(k.contact, "  |  ", { color: SOFT }),
  );
  let y = TOP;
  if (top) y += sheet(0).put(top, x, y, w) + k.gap(24);
  const pieces = shownSections(cv).flatMap((part, i): Piece[] => {
    const title = titled(cv, k, part);
    const [first, ...others] = partPieces(cv, part, k, w, report);
    if (!first) return [];
    const gap = i ? k.gap(23) : 0;
    if (!title) return [{ ...first, gap }, ...others];
    const line = { color: k.color, width: 1 };
    return [
      { block: box(title, { pad: [0, 0, 3, 0], bottom: line }), gap, keep: true },
      { ...first, gap: k.gap(9) },
      ...others,
    ];
  });
  const { pages, end } = flow(pieces, (n) => ({ x, w, y: n ? TOP : y, bottom: BOTTOM }), sheet);
  const drawn = Array.from({ length: pages }, (_, n) => {
    const on = sheet(n);
    if (mark) drawMark(on);
    if (pages > 1)
      on.put(
        text(`${n + 1} / ${pages}`, {
          ...kit(cv, 1).type({ size: 11, color: "#5b6b6a", align: "right" }),
          from: "fixed:page",
        }),
        x,
        A4.h - 38.5,
        w,
      );
    return on.page();
  });
  return { pages: drawn, last: (end - TOP) / (BOTTOM - TOP) };
}

/** The pages of a CV. `mark`: with the line of Corex Tools (TOOL-22). */
export const cvDraw =
  (cv: Cv, _photo: Picture | null, mark: boolean): Draw =>
  (report) => {
    const usual = drawAt(cv, mark, 1, report);
    const count = usual.pages.length;
    // A few lines alone on a last page look like a mistake. Slightly smaller letters bring them
    // back, as a person would do it by hand; if that does not help, nothing gets smaller.
    if (count > 1 && usual.last < 0.16 * (count - 1))
      for (const scale of [0.96, 0.92]) {
        const closer = drawAt(cv, mark, scale, report);
        if (closer.pages.length < count) return closer.pages;
      }
    return usual.pages;
  };
