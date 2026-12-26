// The 16 looks of a CV. The words come from the draft; a look says where each part stands,
// in which letters and with which headings. The person's own choices always win.
import type { CvHeads, CvLetters } from "@/content/cv-looks";
import type { CvLook, CvSection, CvTitle } from "@/content/cv-steps";
import { contrastRatio, darkEnough, mix } from "../draw/color";
import type { Draw } from "../draw/drawing";
import type { Face } from "../draw/fonts";
import {
  art,
  type Block,
  box,
  centered,
  fit,
  flow,
  picture,
  type Piece,
  rich,
  row,
  Sheet,
  stack,
  text,
  textLines,
  wrap,
} from "../draw/layout";
import { drawMark, MARK_ROOM } from "../draw/mark";
import { A4, type Picture } from "../draw/page";
import { circle, rect } from "../draw/path";
import type { LetterReport } from "../draw/text";
import {
  type Cv,
  type CvJob,
  endOf,
  initialsOf,
  isEmptyEntry,
  linesOf,
  shownSections,
  titleOf,
} from "./draft";

const INK = "#1b1b1f";
const SOFT = "#4a4a52";
/** The "Black" of the ready colors, so that the look brings no second black. */
const BLACK = "#0f1f1e";
const TOP = 56;
const BOTTOM = A4.h - MARK_ROOM - 14;

type Side = {
  at: "left" | "right";
  /** With a fill: to the edge of the page, on every page. Without: a column below the top. */
  fill?: "color" | "tint";
  w: number;
  /** Room between the two columns, or inside a filled side. */
  gap: number;
  parts: readonly CvSection[];
  /** What of the top stands here. */
  holds?: "all" | "contact";
};

type Spec = {
  color: string;
  letters: CvLetters;
  heads: CvHeads;
  /** The letters of the text, the headings and the name. */
  size: number;
  head: number;
  name: number;
  /** Room at the left and the right of the text. */
  x: number;
  top: "left" | "center" | "right" | "split" | "initials" | "band" | "pale" | "none";
  /** A thick line below the top. */
  line?: boolean;
  nameInk?: boolean;
  roleColor?: boolean;
  /** The company in the color of the look. */
  places?: boolean;
  /** The summary first and without a title, in this size. */
  lead?: number;
  side?: Side;
  jobs?: "timeline" | "inline";
  skills?: "tags" | "dots";
  /** Short lists that follow each other stand side by side. */
  beside?: boolean;
  /** The title stands beside its part. */
  labels?: boolean;
  /** Certificates in large letters: the license of a driver. */
  license?: boolean;
  numbers?: boolean;
};

const SHORT = ["skills", "certificates", "languages"] as const satisfies CvSection[];
const isShort = (part: CvSection) => (SHORT as readonly CvSection[]).includes(part);

const NAVY = "#1f3a5f";
const TEAL = "#0b6a67";
const PLUM = "#6b2748";
const RUST = "#9a3412";
const GREEN = "#1c6b4a";
const BROWN = "#4a3b2a";

const base = { color: BLACK, letters: "rounded", heads: "plain", size: 13.8, head: 18 } as const;
const specs: Record<CvLook, Spec> = {
  simple: {
    ...base,
    letters: "plain",
    heads: "rule",
    size: 14,
    head: 17,
    name: 34,
    x: 68,
    top: "left",
  },
  classic: {
    ...base,
    letters: "book",
    heads: "center",
    size: 15,
    head: 19,
    name: 40,
    x: 72,
    top: "center",
    lead: 15,
  },
  shaded: { ...base, heads: "band", head: 16, name: 38, x: 60, top: "left", lead: 13.8 },
  compact: {
    ...base,
    color: NAVY,
    heads: "rule",
    size: 12.6,
    head: 17,
    name: 32,
    x: 46,
    top: "right",
    places: true,
    lead: 12.6,
    beside: true,
  },
  modern: {
    ...base,
    color: NAVY,
    size: 14,
    head: 20,
    name: 42,
    x: 40,
    top: "none",
    places: true,
    lead: 16.5,
    side: { at: "left", fill: "color", w: 250, gap: 32, parts: SHORT, holds: "all" },
  },
  "light-side": {
    ...base,
    color: TEAL,
    name: 46,
    x: 44,
    top: "left",
    places: true,
    lead: 13.8,
    side: { at: "right", fill: "tint", w: 244, gap: 28, parts: SHORT, holds: "contact" },
  },
  "top-color": {
    ...base,
    color: PLUM,
    name: 54,
    x: 56,
    top: "band",
    places: true,
    lead: 16,
    side: { at: "right", w: 233, gap: 40, parts: ["education", ...SHORT] },
  },
  timeline: {
    ...base,
    color: RUST,
    name: 50,
    x: 58,
    top: "left",
    places: true,
    lead: 15,
    jobs: "timeline",
    skills: "tags",
  },
  professional: {
    ...base,
    color: NAVY,
    letters: "book",
    heads: "rule",
    size: 14.6,
    name: 42,
    x: 64,
    top: "right",
    line: true,
    places: true,
    lead: 16,
  },
  "results-first": {
    ...base,
    color: TEAL,
    name: 44,
    x: 56,
    top: "right",
    nameInk: true,
    roleColor: true,
    places: true,
    lead: 15,
    numbers: true,
  },
  "two-columns": {
    ...base,
    color: PLUM,
    heads: "caps",
    name: 48,
    x: 52,
    top: "split",
    places: true,
    side: { at: "right", w: 242, gap: 36, parts: ["education", ...SHORT, "references"] },
  },
  initials: {
    ...base,
    color: BROWN,
    letters: "book",
    heads: "bar",
    size: 14.6,
    name: 42,
    x: 60,
    top: "initials",
    nameInk: true,
    places: true,
    lead: 16,
  },
  student: {
    ...base,
    color: GREEN,
    size: 14.5,
    head: 17,
    name: 46,
    x: 60,
    top: "right",
    jobs: "inline",
    labels: true,
  },
  "skills-first": {
    ...base,
    color: NAVY,
    heads: "bar",
    size: 14.6,
    name: 48,
    x: 58,
    top: "left",
    places: true,
    lead: 14.6,
    skills: "dots",
  },
  driver: {
    ...base,
    color: RUST,
    heads: "caps",
    size: 14.4,
    name: 48,
    x: 56,
    top: "pale",
    places: true,
    lead: 16,
    skills: "tags",
    license: true,
  },
  "fresh-start": {
    ...base,
    color: GREEN,
    heads: "rule",
    size: 14.6,
    name: 46,
    x: 36,
    top: "left",
    places: true,
    lead: 17,
    side: { at: "left", fill: "color", w: 240, gap: 28, parts: SHORT, holds: "contact" },
  },
};

/** What the page offers to change only where it does something. */
export const lookFacts = (look: CvLook) => {
  const { labels = false, numbers = false, letters, heads } = specs[look];
  return { ownHeads: !labels, numbers, letters, heads };
};

/** The color of the look, or the person's own, dark enough to be read on white (TOOL-23). */
export const wantedColor = (cv: Cv): string => cv.style.color ?? specs[cv.style.look].color;
export const cvColor = (cv: Cv): string => darkEnough(wantedColor(cv), 4.5);

const sizes = { small: 0.92, normal: 1, large: 1.12 } as const;
const faces: Record<
  CvLetters,
  { text: Face; half: Face; strong: Face; title: Face; track: number }
> = {
  plain: {
    text: "sans-400",
    half: "sans-600",
    strong: "sans-700",
    title: "sans-700",
    track: -0.02,
  },
  rounded: {
    text: "sans-400",
    half: "sans-600",
    strong: "sans-700",
    title: "display-800",
    track: -0.03,
  },
  book: {
    text: "serif-400",
    half: "serif-400",
    strong: "serif-700",
    title: "serif-700",
    track: -0.015,
  },
};

type Ground = "page" | "color" | "tint";
type Say = {
  size?: number;
  strong?: boolean;
  /** A little bolder than the text: the company below a job. */
  half?: boolean;
  color?: string;
  align?: "left" | "center" | "right";
  lead?: number;
};
type Named = { value: string; from: string; strong?: boolean };

/** Letters and colors for one ground. `scale` makes every letter and every gap smaller. */
function kit(cv: Cv, scale: number, ground: Ground = "page") {
  const spec = specs[cv.style.look];
  const main = cvColor(cv);
  // A shaded heading must also be seen on the pale side of a page.
  const pale = mix(main, ground === "tint" ? 20 : 10);
  const dark = ground === "color";
  // On a pale ground the color must be a little darker to be read as well as on white.
  const onPale = darkEnough(main, 4.5, mix(main, ground === "tint" ? 21 : 12));
  const color = dark ? "#ffffff" : ground === "tint" ? onPale : main;
  const quiet = mix("#ffffff", 88, main);
  const [ink, soft] = dark
    ? ["#ffffff", contrastRatio(quiet, main) >= 4.5 ? quiet : "#ffffff"]
    : [INK, SOFT];
  const letters = faces[cv.style.letters ?? spec.letters];
  const size = spec.size;
  const type = ({ size: s = size, strong, half, color = ink, align, lead = 1.5 }: Say) => ({
    face: strong ? letters.strong : half ? letters.half : letters.text,
    size: s * scale,
    color,
    align,
    lead,
  });
  const say = (value: string, from: string, options: Say = {}) =>
    text(value.trim(), { ...type(options), from });
  /** Several texts in one line, each with its own box, and what stands between them. */
  const joined = (parts: Named[], between: string, options: Say = {}) =>
    rich(
      parts
        .filter(({ value }) => value.trim())
        .flatMap(({ value, from, strong }, i) => [
          ...(i ? [{ text: between, from: "fixed:between" }] : []),
          { text: value.trim(), from, ...(strong ? { face: letters.strong } : {}) },
        ]),
      type(options),
    );
  const title = (value: string, from: string, options: Say = {}) =>
    text(value.trim(), {
      ...type({ size: spec.head, color, lead: 1.2, ...options }),
      face: letters.title,
      track: letters.track / 2,
      from,
    });
  // The dot of the book letters is hardly seen.
  const dot = (from: string) => text("•", { ...type({}), face: "sans-400", from });
  const gap = (px: number) => px * scale;
  return {
    spec,
    main,
    pale,
    onPale,
    color,
    ink,
    soft,
    dark,
    letters,
    size,
    type,
    say,
    joined,
    title,
    dot,
    gap,
  };
}
type Kit = ReturnType<typeof kit>;

const contactOf = (cv: Cv): Named[] =>
  (["phone", "email", "place", "link"] as const).map((from) => ({ value: cv[from], from }));

/** Long texts line by line, so that they can go on over the next page. */
function lines(block: Block | null, w: number, report: LetterReport, gap = 0): Piece[] {
  if (!block) return [];
  if (block.height(w, report) < 300) return [{ block, gap }];
  return textLines(block, w, report).map((line, i) => ({ block: line, gap: i ? 0 : gap }));
}

/** Words with something short beside them, which never takes more than its share. */
const beside = (
  words: Block | null,
  short: Block | null,
  w: number,
  report: LetterReport,
  { share = 0.4, align = "baseline" as "baseline" | "bottom" | "middle" | "top" } = {},
) =>
  row(
    [
      { block: words, w: { fr: 1 } },
      short && { block: short, w: Math.min(short.natural(report) + 0.01, w * share) },
    ],
    { gap: 16, align },
  );

/** A narrow column has no room for a date beside a job. */
const NARROW = 300;

/** The line of a career with a dot at each job. The room above is part of the line. */
const onLine = (child: Block | null, k: Kit, above: number, dot: boolean): Block | null => {
  if (!child) return null;
  const inside = box(child, { pad: [above, 0, 0, 24] });
  if (!inside) return null;
  return {
    ...inside,
    draw(on, x, y, w, h) {
      const middle = above + k.size * 0.83;
      const start = dot && !above ? middle : 0;
      on.fill(rect(x + 5, y + start, 2, h - start), mix(k.main, 40));
      if (dot) on.fill(circle(x + 6, y + middle, 6), k.main);
      inside.draw(on, x, y, w, h);
    },
  };
};

type Place = { cv: Cv; k: Kit; w: number; report: LetterReport };

function jobPieces(entry: CvJob, at: string, i: number, { k, w, report }: Place): Piece[] {
  const { size, gap, spec } = k;
  const narrow = w < NARROW;
  const inline = spec.jobs === "inline";
  const inner = w - (spec.jobs === "timeline" ? 24 : 0);
  const time = [
    { value: entry.from, from: `${at}:from` },
    { value: endOf(entry.to), from: `${at}:to` },
  ];
  const place = k.say(entry.place, `${at}:place`, {
    size: size - 0.2,
    half: !inline,
    color: spec.places ? k.color : k.ink,
  });
  const small = { size: size - 1, color: k.soft };
  const name = { value: entry.job, from: `${at}:job`, strong: true };
  const top = narrow
    ? stack(0, k.joined([name], ""), place, k.joined(time, " to ", small))
    : stack(
        1,
        beside(
          k.joined([name], "", { size: size + 1.2 }),
          k.joined(time, " to ", { ...small, align: "right" }),
          inner,
          report,
          { share: inner < 480 ? 0.5 : 0.4 },
        ),
        place,
      );
  const did = linesOf(entry.did).flatMap((line, n) => {
    const block = k.say(line, `${at}:did`);
    const dotted = inline
      ? block
      : row([
          { block: k.dot(`${at}:did`), w: gap(narrow ? 12 : 18) },
          { block, w: { fr: 1 } },
        ]);
    return lines(dotted, inner, report, n ? 0 : gap(inline ? 1 : 4));
  });
  const [first, ...rest] = did;
  const above = i ? gap(14) : 0;
  const pieces: Piece[] = top
    ? [{ block: top, gap: above, keep: did.length > 0 }, ...did]
    : first
      ? [{ ...first, gap: above }, ...rest]
      : [];
  if (spec.jobs !== "timeline") return pieces;
  return pieces.map((piece, n) => ({
    ...piece,
    gap: 0,
    block: onLine(piece.block, k, piece.gap ?? 0, n === 0),
  }));
}

/** The pieces of one part, without its title. */
function partPieces(part: CvSection, place: Place, lead?: number): Piece[] {
  const { cv, k, w, report } = place;
  const { size, gap, spec } = k;
  const narrow = w < NARROW;
  if (part === "summary") {
    const align = spec.top === "center" && lead ? "center" : "left";
    return lines(k.say(cv.summary, "summary", { size: lead, align }), w, report);
  }
  if (part === "work" || part === "volunteer") {
    const jobs = cv[part].map((entry, i) => ({ entry, at: `${part}:${i}` }));
    return jobs
      .filter(({ entry }) => !isEmptyEntry(entry))
      .flatMap(({ entry, at }, i) => jobPieces(entry, at, i, place));
  }
  if (part === "education") {
    const schools = cv.education.map((entry, i) => ({ entry, at: `education:${i}` }));
    return schools
      .filter(({ entry }) => !isEmptyEntry(entry))
      .map(({ entry, at }, i) => {
        const title = { value: entry.title, from: `${at}:title`, strong: true };
        const school = { value: entry.school, from: `${at}:school` };
        const year = { value: endOf(entry.year), from: `${at}:year` };
        const date = k.joined([year], "", { size: size - 1, color: k.soft, align: "right" });
        const more = k.say(entry.more, `${at}:more`);
        const block = narrow
          ? stack(0, k.joined([title], ""), k.joined([school, year], ", "), more)
          : spec.labels
            ? stack(0, beside(k.joined([title], ""), date, w, report), k.joined([school], ""), more)
            : stack(0, beside(k.joined([title, school], ", "), date, w, report), more);
        return { block, gap: i ? gap(6) : 0 };
      });
  }
  if (part === "references")
    return cv.references
      .map((entry, i) => {
        const at = `references:${i}`;
        return stack(
          0,
          k.joined(
            [
              { value: entry.name, from: `${at}:name`, strong: spec.labels },
              { value: entry.about, from: `${at}:about` },
            ],
            ", ",
          ),
          k.say(entry.contact, `${at}:contact`),
        );
      })
      .filter(Boolean)
      .map((block, i) => ({ block, gap: i ? gap(6) : 0 }));
  const list = linesOf(cv[part]);
  if (part === "own" || narrow) return list.flatMap((line) => lines(k.say(line, part), w, report));
  if (part === "skills" && spec.skills) {
    const tag = (line: string) =>
      box(k.say(line, part, { size: size - 0.8, strong: true, color: k.onPale }), {
        pad: [gap(3), gap(10)],
        fill: k.pale,
        radius: 6,
      });
    // Without room for its box, a list of dots becomes one of tags as well.
    return wrap(list.map(tag), w, gap(7), report).map((block, i) => ({
      block,
      gap: i ? gap(7) : 0,
    }));
  }
  const license = part === "certificates" && spec.license;
  return lines(
    k.say(list.join(part === "skills" ? ", " : "; "), part, {
      strong: license,
      size: license ? 16.5 : size,
    }),
    w,
    report,
  );
}

/** The title of a part in the chosen style. */
function heading(k: Kit, cv: Cv, title: CvTitle, heads: CvHeads): Block | null {
  const from = `title:${title}`;
  const words = titleOf(cv, title);
  const { gap, color, main, dark } = k;
  if (heads === "band")
    return box(
      k.title(words, from, {
        size: Math.min(k.spec.head, 16),
        color: dark ? "#ffffff" : cv.style.color || main !== BLACK ? k.onPale : INK,
      }),
      { pad: [gap(5), gap(12)], fill: dark ? mix(main, 78, "#000000") : k.pale, radius: 5 },
    );
  const block = k.title(words, from, { align: heads === "center" ? "center" : "left" });
  const faint = dark ? mix("#ffffff", 50, main) : mix(main, 40);
  if (heads === "rule")
    return box(block, {
      pad: [0, 0, gap(3), 0],
      bottom: { color: dark ? faint : color, width: 1.2 },
    });
  if (heads === "center")
    return box(block, { pad: [0, 0, gap(5), 0], bottom: { color: faint, width: 1 } });
  if (heads === "caps") return box(block, { pad: [gap(7), 0, 0, 0], top: { color, width: 4 } });
  if (heads === "bar" && block) {
    const inside = box(block, { pad: [0, 0, 0, 17] });
    return (
      inside && {
        ...inside,
        draw(on, x, y, w, h) {
          on.fill(rect(x, y, 6, h), color);
          inside.draw(on, x, y, w, h);
        },
      }
    );
  }
  return block;
}

const sectionGap = { band: 20, caps: 20, bar: 20, plain: 21, rule: 21, center: 21 } as const;

/** Parts below each other, each with its title. */
function sections(parts: readonly CvSection[], place: Place): Piece[] {
  const { cv, k, w, report } = place;
  const { spec, gap } = k;
  const heads = spec.labels ? "plain" : (cv.style.heads ?? spec.heads);
  const pieces: Piece[] = [];
  const add = (more: Piece[], above: number) => {
    const [first, ...others] = more;
    if (first) pieces.push({ ...first, gap: pieces.length ? above : 0 }, ...others);
  };
  const titled = (part: CvSection, words: Piece[]): Piece[] => {
    const title = heading(k, cv, part, heads);
    const [first, ...others] = words;
    if (!first || !title) return words;
    return [{ block: title, keep: true }, { ...first, gap: gap(8) }, ...others];
  };
  const above = gap(sectionGap[heads]);

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (spec.labels) {
      add(labelled(part, place), 0);
      continue;
    }
    // Three short lists in a row share one line of the page.
    if (spec.beside && isShort(part)) {
      const end = parts.findIndex((one, n) => n > i && !isShort(one));
      const group = parts.slice(i, end < 0 ? undefined : end);
      const each = (w - 28 * (group.length - 1)) / group.length;
      const cells = group.map((one) => {
        const list = linesOf(cv[one as (typeof SHORT)[number]]).map((line) => k.say(line, one));
        return stack(gap(7), heading(k, cv, one, heads), stack(0, ...list));
      });
      const block = row(
        cells.map((cell) => ({ block: cell, w: each })),
        { gap: 28 },
      );
      if (block && group.length > 1 && block.height(w, report) < 420) {
        add([{ block }], above);
        i += group.length - 1;
        continue;
      }
    }
    if (part === "skills" && spec.skills === "dots") {
      const panel = dots(place);
      if (panel && panel.height(w, report) < 480) {
        add([{ block: panel }], above);
        continue;
      }
    }
    const own = cv.style.titles[part] !== undefined;
    const first = i === 0 || (i === 1 && spec.skills === "dots");
    if (part === "summary" && spec.lead && first && !own)
      add(partPieces(part, place, spec.lead), above);
    else add(titled(part, partPieces(part, place)), above);
  }
  return pieces;
}

/** Skills in a pale box, two beside each other, each with a dot. */
function dots({ cv, k, w }: Place): Block | null {
  const { gap } = k;
  const list = linesOf(cv.skills);
  const each = (w - 48 - 24) / 2;
  const rows = Array.from({ length: Math.ceil(list.length / 2) }, (_, i) =>
    row(
      [0, 1].map((n) => {
        const line = list[i * 2 + n];
        const words = line ? k.say(line, "skills", { strong: true }) : null;
        const dot = art(18, (on, x, y) =>
          on.fill(circle(x + 4, y + gap(k.size * 0.75), 4), k.main),
        );
        return {
          block:
            words &&
            row([
              { block: dot, w: 18 },
              { block: words, w: { fr: 1 } },
            ]),
          w: each,
        };
      }),
      { gap: 24 },
    ),
  );
  const title = k.title(titleOf(cv, "skills"), "title:skills", { color: k.onPale });
  return box(stack(gap(11), title, stack(gap(6), ...rows)), {
    pad: [gap(20), 24],
    fill: mix(k.main, 7),
    radius: 12,
  });
}

/** "Student": a line above, the title beside, and the words next to it. */
function labelled(part: CvSection, place: Place): Piece[] {
  const { cv, k, w } = place;
  const { gap } = k;
  const label = 150;
  const left = label + 24;
  const pieces = partPieces(part, { ...place, w: w - left });
  const line = { color: mix(k.main, 22), width: 1 };
  const shut = (block: Block | null, n: number) =>
    box(block, { pad: [0, 0, n === pieces.length - 1 ? gap(21) : 0, 0] });
  return pieces.map((piece, n) => {
    if (n > 0) return { ...piece, block: box(shut(piece.block, n), { pad: [0, 0, 0, left] }) };
    const words = row(
      [
        { block: k.title(titleOf(cv, part), `title:${part}`), w: label },
        { block: piece.block, w: { fr: 1 } },
      ],
      { gap: 24, align: "baseline" },
    );
    return { ...piece, gap: 0, block: box(shut(words, n), { pad: [gap(21), 0, 0, 0], top: line }) };
  });
}

const PHOTO = 92;

/** The name with what stands around it. */
function topOf({ cv, k, w, report }: Place, photo: Picture | null): Block | null {
  const { spec, gap, size, letters } = k;
  const kind = spec.top;
  const align = kind === "center" ? "center" : "left";
  const light = kind === "band";
  const paint = light ? "#ffffff" : kind === "pale" ? k.onPale : k.color;
  const name = fit(cv.name, {
    ...k.type({ size: spec.name, color: spec.nameInk ? k.ink : paint, align, lead: 1.08 }),
    face: letters.title,
    track: letters.track,
    from: "name",
    lines: 2,
    smallest: 16,
  });
  const role = k.say(cv.role, "role", {
    size: 17,
    align,
    strong: kind === "pale",
    color: light ? "#ffffff" : spec.roleColor ? k.color : k.ink,
    lead: 1.4,
  });
  const contact = contactOf(cv);
  const inSide = spec.side?.holds === "contact";
  const right = ["right", "band", "pale"].includes(kind);
  const quiet = { color: light ? "#ffffff" : right ? k.ink : k.soft, size: size - 0.2 };
  const line = inSide ? null : k.joined(contact, "  |  ", { ...quiet, align });
  const list = stack(
    0,
    ...contact.map(({ value, from }) =>
      k.say(value, from, { ...quiet, align: "right", lead: 1.42 }),
    ),
  );

  const square = picture(photo, PHOTO, PHOTO, { cover: true, radius: 8 });
  const initials = initialsOf(cv.name);
  const mark: Block | null =
    kind === "initials" && initials && !photo
      ? {
          natural: () => PHOTO,
          height: () => PHOTO,
          draw(on, x, y) {
            on.fill(rect(x, y, PHOTO, PHOTO), k.main);
            const words = text(initials, {
              face: letters.title,
              size: 40,
              color: "#ffffff",
              align: "center",
              lead: 1,
              from: "name",
            });
            on.put(words, x, y + 25, PHOTO);
          },
        }
      : square;
  const room = w - (mark && kind !== "center" ? PHOTO + 22 : 0);
  let words: Block | null;
  if (right)
    words = beside(stack(gap(6), name, role), list, room, report, { share: 0.45, align: "bottom" });
  else if (kind === "split")
    words = stack(
      gap(6),
      name,
      beside(
        role,
        k.joined(contact, "  |  ", { ...quiet, size: size - 0.8, align: "right" }),
        room,
        report,
        {
          share: 0.66,
        },
      ),
    );
  else words = stack(gap(5), name, role, line);
  if (kind === "center") return stack(gap(12), centered(mark), words);
  const all = mark
    ? row([{ block: mark, w: PHOTO }, words && { block: words, w: { fr: 1 } }], {
        gap: 22,
        align: "middle",
      })
    : words;
  return spec.line
    ? box(all, { pad: [0, 0, gap(16), 0], bottom: { color: k.color, width: 2 } })
    : all;
}

/** Three numbers in a filled box. */
function numbersOf({ cv, k, w }: Place): Piece[] {
  const { gap, letters } = k;
  const cells = cv.numbers.flatMap(({ number, about }, i) => {
    const block = stack(
      gap(3),
      fit(number, {
        ...k.type({ size: 34, color: "#ffffff", lead: 1.1 }),
        face: letters.title,
        from: `numbers:${i}:number`,
        lines: 1,
        smallest: 14,
      }),
      k.say(about, `numbers:${i}:about`, { size: 13.5, color: "#ffffff", lead: 1.35 }),
    );
    return block ? [{ block, w: { fr: 1 } }] : [];
  });
  const block = cells.length ? row(cells, { gap: 18 }) : null;
  return block && w ? [{ block: box(block, { pad: 20, fill: k.main, radius: 12 }) }] : [];
}

/** What stands in the side: photo, name, contact and the short lists. */
function sidePieces(cv: Cv, side: Side, place: Place, photo: Picture | null): Piece[] {
  const { k } = place;
  const { gap, spec, letters } = k;
  const pieces: Piece[] = [];
  if (side.holds && photo)
    pieces.push({
      block: picture(photo, 120, 120, { cover: true, radius: 60, at: "left" }),
      gap: 0,
    });
  if (side.holds === "all")
    pieces.push({
      block: stack(
        gap(10),
        fit(cv.name, {
          ...k.type({ size: spec.name, lead: 1.02 }),
          face: letters.title,
          track: letters.track,
          from: "name",
          lines: 3,
          smallest: 14,
        }),
        k.say(cv.role, "role", { size: 16, color: k.soft, lead: 1.35 }),
      ),
      gap: gap(22),
    });
  const contact = stack(
    0,
    ...contactOf(cv).map(({ value, from }) =>
      // An email address in one line, a little smaller when it must be.
      fit(value, {
        ...k.type({}),
        from,
        lines: from === "email" ? 1 : 2,
        smallest: 10,
      }),
    ),
  );
  if (side.holds && contact) {
    const title = heading(k, cv, "contact", cv.style.heads ?? spec.heads);
    pieces.push({ block: title, gap: gap(24), keep: true }, { block: contact, gap: gap(7) });
  }
  const [first, ...others] = sections(
    shownSections(cv).filter((part) => side.parts.includes(part)),
    place,
  );
  if (first) pieces.push({ ...first, gap: gap(24) }, ...others);
  return pieces;
}

/** Draws all pages at one size. `last`: how much of the last page is filled, from 0 to 1. */
function drawAt(cv: Cv, photo: Picture | null, mark: boolean, scale: number, report: LetterReport) {
  const spec = specs[cv.style.look];
  const { side } = spec;
  const k = kit(cv, scale);
  const { gap } = k;
  const filled = side?.fill ? side : undefined;
  const ground: Ground = filled?.fill ?? "page";

  // The white part of the page, and the column in it.
  const white = { x: filled?.at === "left" ? filled.w : 0, w: A4.w - (filled?.w ?? 0) };
  const [left, wide] = [white.x + spec.x, white.w - 2 * spec.x];
  const sheets: Sheet[] = [];
  const sheet = (n: number): Sheet => {
    const known = sheets[n];
    if (known) return known;
    const on = (sheets[n] = new Sheet(A4.w, A4.h, report));
    if (filled)
      on.fill(
        rect(filled.at === "left" ? 0 : A4.w - filled.w, 0, filled.w, A4.h),
        filled.fill === "color" ? k.main : mix(k.main, 9),
      );
    return on;
  };
  const place: Place = { cv, k, w: wide, report };

  // A side that holds the name is drawn first, so that the name is the first word of the file.
  const parts = shownSections(cv);
  let y = TOP;
  const top = spec.top === "none" ? null : topOf(place, side?.holds ? null : photo);
  if (top && (spec.top === "band" || spec.top === "pale")) {
    const pad = box(top, {
      pad: [gap(44), spec.x, gap(34), spec.x],
      fill: spec.top === "band" ? k.main : k.pale,
    });
    y = sheet(0).put(pad, 0, 0, A4.w) + gap(26);
  } else if (top) y += sheet(0).put(top, left, y, wide) + gap(spec.labels ? 26 : 22);

  // The summary goes over both columns when it opens the page.
  const [opening] = parts;
  let main = parts.filter((part) => !side?.parts.includes(part));
  if (side && !filled && spec.lead && opening === "summary") {
    const [words, ...more] = sections(["summary"], place);
    if (words?.block && !more.length) {
      y += sheet(0).put(words.block, left, y, wide) + gap(22);
      main = main.filter((part) => part !== "summary");
    }
  }

  const column = side && !filled ? wide - side.w - side.gap : wide;
  const inside: Place = { ...place, w: column };
  const own = [
    ...(spec.numbers ? numbersOf(inside) : []),
    ...sections(main, inside).map((piece, i) =>
      i === 0 && spec.numbers ? { ...piece, gap: gap(20) } : piece,
    ),
  ];
  const frame = (n: number) => ({ x: left, w: column, y: n ? TOP : y, bottom: BOTTOM });
  const flowMain = () => flow(own, frame, sheet);
  const flowSide = () => {
    if (!side) return null;
    const w = filled ? side.w - 2 * side.gap : side.w;
    const x = filled
      ? (side.at === "left" ? 0 : A4.w - side.w) + side.gap
      : left + column + side.gap;
    const pieces = sidePieces(cv, side, { cv, k: kit(cv, scale, ground), w, report }, photo);
    const start = filled ? TOP + 4 : y;
    return flow(pieces, (n) => ({ x, w, y: n ? TOP : start, bottom: BOTTOM }), sheet);
  };
  const ends = side?.holds === "all" ? [flowSide(), flowMain()] : [flowMain(), flowSide()];

  const pages = Math.max(...ends.map((end) => end?.pages ?? 1));
  const last = Math.max(...ends.map((end) => (end?.pages === pages ? end.end : TOP)));
  const drawn = Array.from({ length: pages }, (_, n) => {
    const on = sheet(n);
    if (mark) drawMark(on, white);
    if (pages > 1)
      on.put(
        text(`${n + 1} / ${pages}`, {
          face: "sans-400",
          size: 11,
          color: "#5b6b6a",
          align: "right",
          from: "fixed:page",
        }),
        left,
        A4.h - 38.5,
        wide,
      );
    return on.page();
  });
  return { pages: drawn, last: (last - TOP) / (BOTTOM - TOP) };
}

/** The pages of a CV. `mark`: with the line of Corex Tools (TOOL-22). */
export const cvDraw =
  (cv: Cv, photo: Picture | null, mark: boolean): Draw =>
  (report) => {
    const size = sizes[cv.style.size];
    const usual = drawAt(cv, photo, mark, size, report);
    const count = usual.pages.length;
    // A few lines alone on a last page look like a mistake. Slightly smaller letters bring them
    // back, as a person would do it by hand; if that does not help, nothing gets smaller.
    if (count > 1 && usual.last < 0.16 * (count - 1))
      for (const share of [0.96, 0.92]) {
        const closer = drawAt(cv, photo, mark, size * share, report);
        if (closer.pages.length < count) return closer.pages;
      }
    return usual.pages;
  };

/** The first page of a CV in several looks, for choosing one. */
export const looksDraw =
  (cv: Cv, photo: Picture | null, looks: readonly CvLook[]): Draw =>
  (report) =>
    looks.flatMap(
      (look) => cvDraw({ ...cv, style: { ...cv.style, look } }, photo, false)(report)[0] ?? [],
    );
