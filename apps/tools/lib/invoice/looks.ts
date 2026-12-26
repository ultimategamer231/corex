// The 12 looks of invoices and receipts and the 8 designs of their table. A look draws the top
// of the first page and says where the rest goes; what is on the paper is the same for all.
import { type Currency, formatMoney, money } from "@corex/core/money";
import {
  type InvoiceLook,
  invoiceLooks,
  type InvoiceTable,
  invoiceTableList,
  type InvoiceTitle,
} from "@/content/invoices";
import { longDay } from "../day";
import { darkEnough, mix } from "../draw/color";
import type { Draw } from "../draw/drawing";
import type { Face } from "../draw/fonts";
import {
  type Block,
  box,
  type Child,
  fit,
  flow,
  type Piece,
  picture,
  rich,
  row,
  rule,
  shrink,
  Sheet,
  space,
  stack,
  text,
  textLines,
} from "../draw/layout";
import { drawMark, MARK_ROOM } from "../draw/mark";
import { A4, type Picture } from "../draw/page";
import { CUBIC, LINE, MOVE, type Path, polygon, rect, roundRect } from "../draw/path";
import type { LetterReport } from "../draw/text";
import {
  type InvoicePaper,
  newItem,
  type Paper,
  type ReceiptPaper,
  receiptSums,
  titleOf,
} from "./draft";
import { digitsOf, isEmptyItem, readAmount, type Sums, sums } from "./sums";
import { amountInWords } from "./words";

const INK = "#1b1b1f";
const SOFT = "#4a4a52";
const GRAY = "#5b6b6a";
const WHITE = "#ffffff";

type Big = "tint" | "band" | "line" | "box";
const bigs: Record<InvoiceLook, Big> = {
  classic: "tint",
  bold: "band",
  simple: "line",
  compact: "line",
  "side-color": "tint",
  letterhead: "line",
  corner: "band",
  framed: "box",
  "big-total": "line",
  elegant: "line",
  "side-panel": "tint",
  "fact-bar": "box",
};

type Pads = Record<Big, [number, number]>;
const PADS: Pads = { tint: [13, 16], band: [13, 16], box: [12, 15], line: [10, 2] };
const PADS_LARGE: Pads = { tint: [22, 26], band: [22, 26], box: [20, 24], line: [18, 2] };

/** The color of a look, or the person's own, dark enough to be read on white (TOOL-23). */
export const wantedColor = (style: Paper["style"]): string =>
  style.color ?? invoiceLooks[style.look].color;
export const paperColor = (style: Paper["style"]): string => darkEnough(wantedColor(style), 4.5);

type Say = {
  size?: number;
  weight?: 400 | 600 | 700 | 800;
  color?: string;
  align?: "left" | "center" | "right";
  lead?: number;
  tab?: boolean;
};
type Names = { value: string; from: string };

/** The letters and words that every look uses. */
function kit(paper: Paper, logo: Picture | null) {
  const { style, business } = paper;
  const color = paperColor(style);
  const serif = style.look === "letterhead" || style.look === "elegant";
  const faces: Record<NonNullable<Say["weight"]>, Face> = serif
    ? { 400: "serif-400", 600: "serif-700", 700: "serif-700", 800: "serif-700" }
    : { 400: "sans-400", 600: "sans-600", 700: "sans-700", 800: "display-800" };
  const type = ({ size = 14, weight = 400, color: own = INK, align, lead = 1.5, tab }: Say) => ({
    face: faces[weight],
    size,
    color: own,
    align,
    lead,
    tab,
    ...(weight === 800 ? { track: serif ? -0.01 : -0.03 } : {}),
  });
  const say = (value: string, from: string, options: Say = {}) =>
    text(value, { ...type(options), from });
  /** One line of several texts, each with its own box. */
  const line = (parts: (Names & Partial<Say>)[], options: Say = {}) => {
    const kept = parts.filter((part) => part.value.trim());
    return rich(
      kept.map(({ value, from, weight }, i) => ({
        text: i < kept.length - 1 && !value.endsWith(" ") ? `${value} ` : value,
        from,
        ...(weight ? { face: faces[weight] } : {}),
      })),
      type(options),
    );
  };
  /** Names and titles of any length get smaller before they take more lines. */
  const loud = (
    value: string,
    from: string,
    size: number,
    options: Say & { lines?: number } = {},
  ) =>
    fit(value, {
      ...type({ weight: 800, lead: 1.1, ...options, size }),
      from,
      lines: options.lines ?? 2,
      smallest: Math.min(size, 14),
    });
  /** Text that stays on a few lines: a long one gets smaller first. */
  const small = (value: string, from: string, lines: number, options: Say) =>
    fit(value, { ...type(options), from, lines, smallest: 8.5 });
  const title = (name: InvoiceTitle, options: Say = {}) =>
    say(titleOf(style, name), `title:${name}`, options);
  const loudTitle = (name: InvoiceTitle, size: number, options: Say & { lines?: number } = {}) =>
    loud(titleOf(style, name), `title:${name}`, size, options);
  const label = (name: InvoiceTitle, light = false) =>
    title(name, { size: 12, weight: 600, color: light ? WHITE : GRAY });

  const contact: Names[] = [
    { value: short(business.address, 3), from: "business:address" },
    { value: business.phone, from: "business:phone" },
    { value: business.email, from: "business:email" },
  ].filter(({ value }) => value.trim());
  const taxNumber = (options: Say) =>
    business.taxNumber.trim()
      ? line(
          [
            { value: titleOf(style, "taxNumber"), from: "title:taxNumber" },
            { value: business.taxNumber, from: "business:taxNumber" },
          ],
          options,
        )
      : null;
  const contacts = (options: Say = {}): Block | null => {
    const own = { size: 13, color: SOFT, ...options };
    return stack(
      0,
      ...contact.map(({ value, from }) =>
        small(value, from, from === "business:address" ? 4 : 2, own),
      ),
      taxNumber(own),
    );
  };
  /** The logo of the person; on a colored ground it stands on white. */
  const mark = (size: number, on: { white?: boolean; at?: "left" | "center" } = {}) => {
    const image = picture(
      logo,
      on.white ? size * 0.78 : size * 1.6,
      on.white ? size * 0.78 : size,
      {
        at: on.at ?? "left",
      },
    );
    if (!image || !on.white) return image;
    return box(
      { ...image, natural: () => size * 0.78, height: () => size * 0.78, draw: middle(image) },
      { pad: size * 0.11, fill: WHITE, radius: size * 0.2 },
    );
  };
  const name = (size: number, options: Say & { lines?: number } = {}) =>
    loud(business.name, "business:name", size, options);
  /** Logo, name and address side by side. */
  const brand = (
    options: {
      logo?: number;
      size?: number;
      light?: boolean;
      align?: "left" | "right";
    } = {},
  ): Block | null => {
    const { light = false, align = "left" } = options;
    const image = mark(options.logo ?? 64, { white: light });
    return row(
      [
        image && { block: image, w: "auto" },
        {
          block: stack(
            4,
            name(options.size ?? 22, {
              align,

              ...(light ? { color: WHITE } : {}),
            }),
            contacts({ align, ...(light ? { color: WHITE } : {}) }),
          ),
          w: align === "right" ? "auto" : { fr: 1 },
        },
      ],
      { gap: 16 },
    );
  };

  const { content } = paper;
  const person: Names =
    paper.kind === "invoice"
      ? { value: paper.content.customer, from: "customer" }
      : { value: paper.content.from, from: "from" };
  const to = (light = false): Block | null => {
    const ink = light ? WHITE : INK;
    const who = stack(
      0,
      small(person.value, person.from, 3, { size: 16, weight: 700, color: ink, lead: 1.35 }),
      small(short(content.details, 5), "details", 6, { size: 13, color: light ? WHITE : SOFT }),
    );
    return who && stack(3, label(paper.kind === "invoice" ? "billTo" : "receivedFrom", light), who);
  };
  const fact = (name: InvoiceTitle, value: Names, light = false): Block | null =>
    value.value.trim()
      ? stack(
          3,
          label(name, light),
          say(value.value, value.from, { weight: 600, color: light ? WHITE : INK, lead: 1.4 }),
        )
      : null;
  const facts = (light = false): Block[] =>
    [
      fact("date", { value: longDay(content.date), from: "date" }, light),
      paper.kind === "invoice"
        ? fact("due", { value: longDay(paper.content.due), from: "due" }, light)
        : null,
    ].filter((block): block is Block => Boolean(block));
  /** The person's own lines, up to four next to each other. */
  const ownLines = (): Block | null => {
    const blocks = content.lines.flatMap(({ name, value }, i) => {
      const block = stack(
        3,
        small(name, `line:${i}:name`, 2, { size: 12, weight: 600, color: GRAY }),
        small(value, `line:${i}:value`, 3, { weight: 600, lead: 1.4 }),
      );
      return value.trim() && block ? [block] : [];
    });
    return row(
      blocks.map((block) => ({ block, w: { fr: 1 } })),
      { gap: 24 },
    );
  };
  const number = (options: Say = {}) =>
    content.number.trim()
      ? line(
          [
            { value: titleOf(style, "number"), from: "title:number" },
            { value: content.number, from: "number" },
          ],
          { size: 16, weight: 700, ...options },
        )
      : null;
  const heading = (size: number, options: Say & { lines?: number } = {}) =>
    loudTitle(paper.kind, size, { color, ...options });
  return {
    color,
    serif,
    say,
    line,
    loud,
    small,
    title,
    loudTitle,
    label,
    contact,
    taxNumber,
    contacts,
    mark,
    name,
    brand,
    to,
    fact,
    facts,
    ownLines,
    number,
    heading,
    /** Customer, date and the day to pay by, side by side. */
    toAndFacts: () =>
      row(
        [
          { block: to(), w: { fr: 1.5 } },
          ...facts().map((block) => ({ block, w: { fr: 1 } })),
          // A receipt has one day; it stands where the first one of an invoice stands.
          paper.kind === "receipt" && { block: null, w: { fr: 1 } },
        ],
        {
          gap: 24,
        },
      ),
  };
}
type Kit = ReturnType<typeof kit>;

/** A long list of lines, such as an address with many breaks, on `most` lines. */
function short(value: string, most: number): string {
  const lines = value
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...lines.slice(0, most - 1), lines.slice(most - 1).join(", ")].filter(Boolean).join("\n");
}

/** Puts a picture into the middle of the place it gets. */
const middle =
  (image: Block): Block["draw"] =>
  (on, x, y, w, h) => {
    const [iw, ih] = [image.natural(on.report), image.height(w, on.report)];
    image.draw(on, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  };

/** Both ends of a line; the second one keeps its width, up to a good part of the page. */
function ends(left: Child, right: Child, gap = 24, align: "top" | "middle" | "bottom" = "top") {
  const kept = right || null;
  return row(
    [{ block: left || null, w: { fr: 1 } }, kept && { block: atMost(kept, 0.42), w: "auto" }],
    { gap, align },
  );
}
/** A block that never takes more than a share of a page's width. */
const atMost = (block: Block, share: number): Block => ({
  ...block,
  natural: (report) => Math.min(block.natural(report), A4.w * share),
});

const thin = (color: string, width = 1) => ({ color, width });

/** The table: a head that comes back on every page, and one piece for each item. */
function tablePieces(paper: InvoicePaper, k: Kit, counted: Sums, w: number, report: LetterReport) {
  const { style, content } = paper;
  const design: InvoiceTable = style.table ?? invoiceLooks[style.look].table;
  const { color } = k;
  const compact = design === "compact";
  const size = compact ? 12.5 : 14;
  const up = design === "roomy" ? 19 : compact ? 5 : 12;
  const edge = ["lines", "no-lines", "roomy"].includes(design) ? 2 : 14;
  const between = w > 600 ? 34 : 22;
  const light = mix(color, 24);
  const strong = mix(color, 45);

  const items = content.items.flatMap((item, i) =>
    isEmptyItem(item) ? [] : [{ item, i, amount: counted.amounts[i] ?? null }],
  );
  const cells = items.map(({ item, i, amount }) => {
    const price = readAmount(item.price, content.currency);
    const at = `item:${i}`;
    const right = { size, align: "right", tab: true } as const;
    return [
      k.say(item.name, `${at}:name`, { size, weight: 600, lead: 1.4 }),
      k.say(item.quantity.trim(), `${at}:quantity`, right),
      k.say(typeof price === "bigint" ? digitsOf(price) : "", `${at}:price`, right),
      k.say(amount === null ? "" : digitsOf(amount), "fixed:sum", { ...right, weight: 600 }),
    ];
  });
  const headColor = design === "color-top" ? WHITE : design === "no-lines" ? GRAY : color;
  const heads = (["item", "quantity", "price", "amount"] as const).map((name, i) =>
    k.title(name, {
      size: compact ? 12 : 13,
      weight: 600,
      color: headColor,
      align: i ? "right" : "left",
      lead: 1.4,
    }),
  );
  // The numbers get the width they need; a long title of a column takes several lines.
  const widths = [1, 2, 3].map((column) =>
    Math.max(
      40,
      Math.min(heads[column]?.natural(report) ?? 0, 84),
      ...cells.map((line) => Math.min(line[column]?.natural(report) ?? 0, 130)),
    ),
  );
  const line = (blocks: (Block | null)[], pad: number) => {
    const inside = row(
      blocks.map((block, i) => ({ block, w: i ? (widths[i - 1] ?? 0) : { fr: 1 } })),
      { gap: between },
    );
    return inside && box(inside, { pad: [pad, edge] });
  };
  /** Lines between the columns of a grid, in the middle of the gap. */
  const grid = (block: Block, top: boolean): Block => ({
    ...block,
    draw(on, x, y, width, h) {
      block.draw(on, x, y, width, h);
      const lines = [x + 0.5, x + width - 0.5];
      let right = x + width - edge;
      for (const own of [...widths].reverse()) {
        right -= own;
        lines.push(right - between / 2);
        right -= between;
      }
      for (const at of lines) on.fill(rect(at - 0.5, y, 1, h), strong);
      if (top) on.fill(rect(x, y, width, 1), strong);
      on.fill(rect(x, y + h - 1, width, 1), strong);
    },
  });
  /** The sides and the round corners of "Boxed", drawn a row at a time. */
  const boxed = (block: Block, part: "top" | "row" | "end"): Block => ({
    ...block,
    draw(on, x, y, width, h) {
      const [r, half] = [12, 0.75];
      const [l, t, e, b] = [x + half, y + (part === "top" ? half : 0), x + width - half, y + h];
      if (part === "top") {
        on.fill(roundRect(x, y, width, h, [r, r, 0, 0]), mix(color, 10));
        block.draw(on, x, y, width, h);
        on.stroke(corner(l, b, e, t, r), strong, 1.5);
        return;
      }
      block.draw(on, x, y, width, h);
      if (part === "end") {
        on.stroke(corner(l, y, e, b - half, r), strong, 1.5);
        return;
      }
      on.fill(rect(x, y, 1.5, h), strong);
      on.fill(rect(x + width - 1.5, y, 1.5, h), strong);
      on.fill(rect(x + 1.5, b - 1, width - 3, 1), light);
    },
  });

  const headLine = line(heads, Math.min(up, 11));
  const head =
    headLine &&
    {
      "color-top": () => box(headLine, { fill: color }),
      lines: () => box(headLine, { bottom: thin(color, 2) }),
      grid: () => {
        const filled = box(headLine, { fill: mix(color, 10) });
        return filled && grid(filled, true);
      },
      striped: () => box(headLine, { bottom: thin(color, 2) }),
      boxed: () => boxed(headLine, "top"),
      "no-lines": () => headLine,
      roomy: () => box(headLine, { bottom: thin(color, 2) }),
      compact: () => box(headLine, { bottom: thin(color, 2) }),
    }[design]();
  const rows = cells.map((blocks, n) => {
    const inside = line(blocks, up) ?? space(0);
    if (design === "striped") return n % 2 === 0 ? box(inside, { fill: mix(color, 7) }) : inside;
    if (design === "no-lines") return inside;
    if (design === "grid") return grid(inside, false);
    if (design === "boxed") return boxed(inside, n === cells.length - 1 ? "end" : "row");
    return box(inside, { bottom: thin(light) });
  });
  return { head, rows };
}

/** A line around three sides with two round corners; `far` is the side with the corners. */
function corner(left: number, open: number, right: number, far: number, r: number): Path {
  const turn = far > open ? -r : r;
  const near = turn * (1 - 0.44771525);
  const side = r * 0.44771525;
  return [
    ...[MOVE, left, open, LINE, left, far + turn],
    ...[CUBIC, left, far + turn - near, left + side, far, left + r, far],
    ...[LINE, right - r, far],
    ...[CUBIC, right - side, far, right, far + turn - near, right, far + turn],
    ...[LINE, right, open],
  ];
}

const amountOf = (cents: bigint, currency: Currency) =>
  formatMoney(money(cents < 0n ? -cents : cents, currency));

/** What is still to pay, under the name it has then. */
function openAmount(paper: InvoicePaper, counted: Sums) {
  const name: InvoiceTitle =
    counted.balance < 0n ? "giveBack" : counted.deposit > 0n ? "balance" : "total";
  return { name, value: amountOf(counted.balance, paper.content.currency) };
}

function totals(paper: InvoicePaper, k: Kit, counted: Sums, big: Big | null): Block | null {
  const { content, style } = paper;
  const { currency } = content;
  const minus = (cents: bigint) => digitsOf(-cents);
  const line = (
    left: Block | null,
    value: string,
    options: Say & { pad?: number } = {},
    from = "fixed:sum",
  ) =>
    row(
      [
        { block: left, w: { fr: 1 } },
        {
          block: k.say(value, from, { align: "right", tab: true, ...options }),
          w: "auto",
        },
      ],
      { gap: 12 },
    );
  const rows: Child[] = [];
  const add = (child: Child, pad: [number, number] = [4.5, 4.5]) =>
    rows.push(child && box(child, { pad: [pad[0], 0, pad[1], 0] }));
  const changes = counted.discount > 0n || counted.tax > 0n || counted.delivery > 0n;
  if (changes) add(line(k.title("subtotal"), digitsOf(counted.subtotal)));
  if (counted.discount > 0n)
    add(
      line(
        k.line([
          { value: titleOf(style, "discount"), from: "title:discount" },
          ...(content.discount.kind === "percent"
            ? [{ value: percent(content.discount.value), from: "discount" }]
            : []),
        ]),
        minus(counted.discount),
        {},
        // In percent it is typed next to the title, and this is what it comes to.
        content.discount.kind === "amount" ? "discount" : "fixed:sum",
      ),
    );
  if (counted.tax > 0n)
    add(
      line(
        k.line([
          { value: content.tax.name, from: "taxName" },
          { value: percent(content.tax.rate), from: "tax" },
        ]),
        digitsOf(counted.tax),
      ),
    );
  if (counted.delivery > 0n)
    add(line(k.title("delivery"), digitsOf(counted.delivery), {}, "delivery"));
  const open = openAmount(paper, counted);
  if (counted.deposit > 0n || !big) {
    const total = line(k.title("total", { weight: 700 }), amountOf(counted.total, currency), {
      weight: 700,
    });
    rows.push(
      box(total, {
        pad: [4.5, 0],
        ...(changes ? { top: thin(mix(k.color, 28)) } : {}),
      }),
    );
  }
  if (counted.deposit > 0n) add(line(k.title("deposit"), minus(counted.deposit), {}, "deposit"));
  if (big) {
    const ink = big === "band" ? WHITE : big === "line" ? INK : k.color;
    rows.push(space(8));
    rows.push(
      framed(
        row(
          [
            {
              block: k.title(open.name, { weight: 700, color: ink, lead: 1.3 }),
              w: { fr: 1 },
            },
            {
              block: k.say(open.value, "fixed:sum", {
                size: open.value.length > 15 ? 18 : open.value.length > 12 ? 21 : 24,
                weight: 800,
                color: ink,
                align: "right",
                lead: 1.1,
              }),
              w: "auto",
            },
          ],
          { gap: 12, align: "middle" },
        ),
        k,
        big,
        PADS[big],
        9,
      ),
    );
  }
  if (counted.other) {
    const title = counted.other.currency === "LRD" ? "inLRD" : "inUSD";
    add(
      line(
        k.line(
          [
            { value: titleOf(style, title), from: `title:${title}` },
            { value: content.other.rate.trim(), from: "rate" },
          ],
          { size: 13, color: SOFT },
        ),
        amountOf(counted.other.amount, counted.other.currency),
        { size: 13, color: SOFT },
      ),
      [8, 4],
    );
  }
  return stack(0, ...rows);
}

const percent = (typed: string) => `${typed.trim().replace(/\s*%$/, "")}%`;

/** The frame of the big amount, in the way of the look. */
function framed(child: Child, k: Kit, big: Big, pad: [number, number], radius: number) {
  if (big === "tint") return box(child, { pad, fill: mix(k.color, 8), radius });
  if (big === "band") return box(child, { pad, fill: k.color });
  if (big === "box") return box(child, { pad, border: thin(k.color, 2), radius });
  return box(child, { pad, top: thin(k.color, 2), bottom: thin(k.color, 2) });
}

/** The amount and all about the payment, on a receipt. */
function paid(paper: ReceiptPaper, k: Kit, big: Big | null, narrow: boolean): Piece[] {
  const { content } = paper;
  const counted = receiptSums(content);
  const ink = big === "band" ? WHITE : INK;
  const amount =
    big &&
    framed(
      stack(
        2,
        k.title("received", { size: 13, weight: 600, color: ink }),
        k.loud(amountOf(counted.amount, content.currency), "amount", narrow ? 42 : 50, {
          color: ink,
          lines: 1,
          lead: 1.12,
        }),
        k.say(amountInWords(counted.amount, content.currency), "fixed:words", {
          size: 15,
          color: ink,
          lead: 1.4,
        }),
      ),
      k,
      big,
      PADS_LARGE[big],
      12,
    );
  const line = (name: InvoiceTitle, value: Names) =>
    value.value.trim()
      ? box(
          row(
            [
              {
                block: k.title(name, { size: 14.5, color: GRAY, lead: 1.4 }),
                w: narrow ? 140 : 160,
              },
              {
                block: k.say(value.value, value.from, { size: 14.5, weight: 600, lead: 1.4 }),
                w: { fr: 1 },
              },
            ],
            { gap: 14 },
          ),
          { pad: [11, 0], bottom: thin(mix(k.color, 22)) },
        )
      : null;
  const lines = [
    line("reason", { value: content.reason, from: "reason" }),
    line("way", { value: content.way, from: "way" }),
    line("reference", { value: content.reference, from: "reference" }),
    leftLine(paper, line),
  ].filter((block): block is Block => Boolean(block));
  return [
    { block: amount, keep: true },
    // The place to sign never stands alone on a page.
    ...lines.map((block, i) => ({ block, gap: i ? 0 : 20, keep: i === lines.length - 1 })),
    { block: signatures(paper, k), gap: 50 },
  ];
}

/** "Balance left", or what the customer gets back after paying more. */
function leftLine(
  { content }: ReceiptPaper,
  line: (name: InvoiceTitle, value: Names) => Block | null,
): Block | null {
  const { left } = receiptSums(content);
  if (left === null) return null;
  const typed = content.invoice?.currency !== content.currency;
  return line(left < 0n ? "giveBack" : "left", {
    value: amountOf(left, content.currency),
    from: typed ? "left" : "fixed:sum",
  });
}

function signatures(paper: ReceiptPaper, k: Kit): Block | null {
  const place = (name: InvoiceTitle, value: Names) =>
    stack(
      6,
      box(k.say(value.value, value.from, { size: 16, weight: 600, lead: 1.4 }) ?? space(22.4), {
        pad: [0, 0, 4, 0],
        bottom: thin(INK),
      }),
      k.title(name, { size: 13, color: GRAY }) ?? space(1),
    );
  return row(
    [
      {
        block: place("receivedBy", { value: paper.content.receivedBy, from: "receivedBy" }),
        w: { fr: 1 },
      },
      { block: place("signature", { value: "", from: "" }), w: { fr: 1 } },
    ],
    { gap: 40, align: "bottom" },
  );
}

/** Where a look puts things. */
type Plan = {
  /** Left edge and width of the middle part. */
  x: number;
  w: number;
  /** Where a second page begins, and how far down every page goes. */
  top: number;
  bottom: number;
  /** What stands on every page behind the text. */
  every?: (on: Sheet) => void;
  /** Draws the top of the first page and says where the table may begin. */
  first: (on: Sheet) => number;
  /** The big amount stands at the top already. */
  noBig?: boolean;
  narrow?: boolean;
  /** Notes under the totals and not beside them. */
  notesBelow?: boolean;
  /** Where the Corex line goes. */
  mark?: Parameters<typeof drawMark>[1];
};

function planOf(paper: Paper, k: Kit, counted: Sums | null): Plan {
  const { look } = paper.style;
  const { color } = k;
  const page = { x: 60, w: A4.w - 120, top: 54, bottom: A4.h - MARK_ROOM - 14 };
  const soft = thin(mix(color, 28));
  /** Puts blocks under each other from `y`, and says where they end. */
  const down = (on: Sheet, x: number, w: number, y: number, ...parts: [Child, number][]) => {
    for (const [block, gap] of parts) if (block) y += on.put(block, x, y, w) + gap;
    return y;
  };
  const titleRight = (size: number, own?: string) =>
    stack(
      4,
      k.heading(size, { align: "right", ...(own ? { color: own } : {}) }),
      k.number({ align: "right", ...(own ? { color: own } : {}) }),
    );
  const open = (): string => {
    if (paper.kind === "receipt")
      return amountOf(receiptSums(paper.content).amount, paper.content.currency);
    return counted ? openAmount(paper, counted).value : "";
  };

  switch (look) {
    case "classic":
      return {
        ...page,
        first: (on) =>
          down(
            on,
            60,
            page.w,
            54,
            [ends(k.brand(), titleRight(38)), 30],
            [box(k.toAndFacts(), { pad: [20, 0], top: soft, bottom: soft }), 32],
          ),
      };
    case "bold":
      return {
        ...page,
        first: (on) => {
          const band = ends(k.brand({ light: true }), titleRight(54, WHITE), 24, "middle");
          const high = Math.max(120, (band?.height(page.w, on.report) ?? 0) + 92);
          on.fill(rect(0, 0, A4.w, high), color);
          on.put(band, 60, 46, page.w, high - 92);
          return down(on, 60, page.w, high + 36, [k.toAndFacts(), 36]);
        },
      };
    case "simple": {
      const [x, w] = [72, A4.w - 144];
      return {
        ...page,
        x,
        w,
        top: 64,
        first: (on) => {
          const from = stack(
            3,
            k.label("from"),
            stack(0, k.name(16, { weight: 700, lead: 1.35, lines: 3 }), k.contacts()),
          );
          const day = longDay(paper.content.date);
          const under = k.line(
            [
              ...(paper.content.number.trim()
                ? [
                    { value: titleOf(paper.style, "number"), from: "title:number" },
                    { value: paper.content.number.trim() + (day ? "," : ""), from: "number" },
                  ]
                : []),
              { value: day, from: "date" },
            ],
            { size: 16, color: SOFT },
          );
          const last = paper.kind === "invoice" ? k.facts().slice(day ? 1 : 0) : [];
          return down(
            on,
            x,
            w,
            64,
            [ends(stack(6, k.heading(44), under), k.mark(56)), 38],
            [
              row(
                [
                  from && { block: from, w: { fr: 1.25 } },
                  { block: k.to(), w: { fr: 1.25 } },
                  ...last.map((block) => ({ block, w: { fr: 1 } })),
                ],
                { gap: 24 },
              ),
              40,
            ],
          );
        },
      };
    }
    case "compact": {
      const [x, w] = [44, A4.w - 88];
      return {
        ...page,
        x,
        w,
        top: 44,
        first: (on) => {
          const brand = k.brand({ logo: 48, size: 18 });
          const title = atMost(titleRight(26) ?? space(0), 0.24);
          const facts = k
            .facts()
            .map((block) => ({ block: atMost(block, 0.19), w: "auto" as const }));
          const top = (between: typeof facts) =>
            row([{ block: brand, w: { fr: 1 } }, ...between, { block: title, w: "auto" }], {
              gap: 28,
              align: "middle",
            });
          // With a long name or address the days move down to the customer.
          const crowded = (top(facts)?.height(w, on.report) ?? 0) > 130;
          return down(
            on,
            x,
            w,
            38,
            [box(top(crowded ? [] : facts), { pad: [0, 0, 16, 0], bottom: thin(color, 2) }), 16],
            [crowded ? k.toAndFacts() : k.to(), 20],
          );
        },
      };
    }
    case "side-color":
      return {
        ...page,
        x: 76,
        w: A4.w - 132,
        every: (on) => on.fill(rect(0, 0, 26, A4.h), color),
        mark: { x: 26 },
        first: (on) =>
          down(
            on,
            76,
            A4.w - 132,
            54,
            [ends(stack(5, k.heading(46), k.number()), k.brand({ align: "right" })), 38],
            [k.toAndFacts(), 36],
          ),
      };
    case "letterhead":
      return {
        ...page,
        first: (on) => {
          const joined = k.line(
            k.contact.flatMap((part, i) => [
              ...(i ? [{ value: "|", from: "fixed:between" }] : []),
              { value: part.value.replace(/\n/g, ", "), from: part.from },
            ]),
            { size: 13, color: SOFT, align: "center" },
          );
          let y = down(
            on,
            60,
            page.w,
            54,
            [k.mark(64, { at: "center" }), 12],
            [k.name(30, { align: "center" }), 5],
            [joined, 0],
            [k.taxNumber({ size: 13, color: SOFT, align: "center" }), 0],
          );
          y += 20;
          on.fill(rect(60, y, page.w, 3), color);
          on.fill(rect(60, y + 6, page.w, 1), color);
          const title = titleOf(paper.style, paper.kind);
          const heading = k.line(
            [
              { value: title, from: `title:${paper.kind}` },
              ...(paper.content.number.trim()
                ? [
                    { value: titleOf(paper.style, "number"), from: "title:number" },
                    { value: paper.content.number, from: "number" },
                  ]
                : []),
            ],
            { size: title.length > 16 ? 24 : 30, weight: 700, color, align: "center", lead: 1.2 },
          );
          return down(on, 60, page.w, y + 34, [heading, 28], [k.toAndFacts(), 32]);
        },
      };
    case "corner":
      return {
        ...page,
        first: (on) => {
          on.fill(
            polygon([
              [374, 0],
              [A4.w, 0],
              [A4.w, 210],
            ]),
            color,
          );
          on.fill(
            polygon([
              [336, 0],
              [374, 0],
              [A4.w, 210],
              [A4.w, 240],
            ]),
            mix(color, 35),
          );
          // The slope leaves less room the further down a line stands.
          const title = stack(
            4,
            k.heading(36, { color: WHITE, align: "right", lines: 1 }),
            k.number({ color: WHITE, align: "right", size: 15 }),
          );
          on.put(title, A4.w - 36 - 210, 42, 210);
          const brand = on.put(k.brand(), 60, 54, 320);
          return down(on, 60, page.w, Math.max(262, 54 + brand + 34), [k.toAndFacts(), 32]);
        },
      };
    case "framed": {
      const [x, w] = [68, A4.w - 136];
      const cell = (block: Block): Block | null =>
        box(block, { pad: [12, 16], border: soft, radius: 12 });
      return {
        ...page,
        x,
        w,
        top: 66,
        bottom: A4.h - MARK_ROOM - 24,
        every: (on) => on.stroke(roundRect(35, 35, A4.w - 70, A4.h - 35 - 36, 16), color, 2),
        mark: { bottom: 10 },
        first: (on) => {
          const to = k.to();
          return down(
            on,
            x,
            w,
            66,
            [ends(k.brand(), titleRight(38)), 28],
            [
              row(
                [
                  to && { block: cell(to), w: { fr: 1.6 } },
                  ...k.facts().map((block) => ({ block: cell(block), w: { fr: 1 } })),
                ],
                { gap: 12, align: "stretch" },
              ),
              28,
            ],
          );
        },
      };
    }
    case "big-total":
      return {
        ...page,
        noBig: true,
        first: (on) => {
          const { kind, content } = paper;
          const words = kind === "receipt" ? receiptSums(content).amount : null;
          const say = { size: 15, weight: 600, color: SOFT } as const;
          const above =
            kind === "receipt"
              ? k.title("received", say)
              : content.due && counted && counted.balance >= 0n
                ? k.line(
                    [
                      { value: titleOf(paper.style, "payBy"), from: "title:payBy" },
                      { value: longDay(content.due), from: "due" },
                    ],
                    say,
                  )
                : k.title(counted ? openAmount(paper, counted).name : "total", say);
          return down(
            on,
            60,
            page.w,
            54,
            [ends(k.brand({ logo: 48, size: 18 }), titleRight(24)), 44],
            [above, 4],
            [
              k.loud(open(), paper.kind === "receipt" ? "amount" : "fixed:sum", 92, {
                color,
                lines: 1,
                lead: 1.08,
              }),
              8,
            ],
            [
              words === null
                ? null
                : k.say(amountInWords(words, content.currency), "fixed:words", { size: 16 }),
              0,
            ],
            [space(28), 0],
            [box(k.toAndFacts(), { pad: [24, 0, 0, 0], top: soft }), 34],
          );
        },
      };
    case "elegant": {
      const [x, w] = [80, A4.w - 160];
      return {
        ...page,
        x,
        w,
        top: 70,
        first: (on) => {
          const days = stack(12, ...k.facts());
          const logo = k.mark(44);
          return down(
            on,
            x,
            w,
            70,
            [ends(k.heading(50), k.number({ size: 17, weight: 400 }), 24, "bottom"), 18],
            [rule(color), 34],
            [
              row(
                [
                  {
                    block: row(
                      [
                        logo && { block: logo, w: "auto" },
                        {
                          block: stack(5, k.name(19, { lines: 3, lead: 1.2 }), k.contacts()),
                          w: { fr: 1 },
                        },
                      ],
                      { gap: 12 },
                    ),
                    w: { fr: 1.5 },
                  },
                  { block: k.to(), w: { fr: 1.35 } },
                  days && { block: days, w: { fr: 1 } },
                ],
                { gap: 22 },
              ),
              38,
            ],
          );
        },
      };
    }
    case "side-panel": {
      const panel = 236;
      const [x, w] = [panel + 36, A4.w - panel - 72];
      return {
        ...page,
        x,
        w,
        narrow: true,
        notesBelow: true,
        every: (on) => on.fill(rect(0, 0, panel, A4.h), color),
        mark: { x: panel },
        first: (on) => {
          down(
            on,
            28,
            panel - 56,
            52,
            [k.mark(72, { white: true }) && ownWidth(k.mark(72, { white: true })), 20],
            [k.name(23, { color: WHITE, lines: 5 }), 12],
            [k.contacts({ size: 12, color: WHITE, lead: 1.6 }), 36],
            [rule(mix(color, 60)), 28],
            [k.to(true), 24],
            ...k.facts(true).map((block): [Child, number] => [block, 24]),
          );
          return down(on, x, w, 52, [
            ends(k.heading(46), k.number({ size: 17 }), 20, "bottom"),
            38,
          ]);
        },
      };
    }
    case "fact-bar":
      return {
        ...page,
        first: (on) => {
          const amount: Child =
            paper.kind === "receipt"
              ? k.fact("received", { value: open(), from: "amount" }, true)
              : counted &&
                k.fact(openAmount(paper, counted).name, { value: open(), from: "fixed:sum" }, true);
          const number = k.fact("number", { value: paper.content.number, from: "number" }, true);
          const cells = [number, ...k.facts(true), amount].filter((c): c is Block => Boolean(c));
          return down(
            on,
            60,
            page.w,
            54,
            [ends(k.brand(), k.heading(44, { align: "right" })), 30],
            [
              box(
                row(
                  cells.map((block) => ({ block, w: { fr: 1 } })),
                  { gap: 18 },
                ),
                { pad: [16, 20], fill: color, radius: 12 },
              ),
              30,
            ],
            [k.to(), 30],
          );
        },
      };
  }
}

const ownWidth = (block: Block | null): Block | null =>
  block && {
    ...block,
    draw: (on, x, y, _w, h) => {
      block.draw(on, x, y, block.natural(on.report), h);
    },
  };

/** All pages of a document. `mark`: with the small Corex line. */
export function paperDraw(paper: Paper, logo: Picture | null, mark: boolean): Draw {
  return (report) => {
    if (paper.kind === "receipt" && paper.style.two)
      return [twoReceipts(paper, logo, mark, report)];
    const k = kit(paper, logo);
    const counted = paper.kind === "invoice" ? sums(paper.content) : null;
    const plan = planOf(paper, k, counted);
    const sheets: Sheet[] = [];
    const sheet = (page: number): Sheet => {
      let on = sheets[page];
      if (!on) {
        on = new Sheet(A4.w, A4.h, report);
        plan.every?.(on);
        sheets[page] = on;
      }
      return on;
    };
    const start = plan.first(sheet(0));
    const own = k.ownLines();
    const pieces: Piece[] = [
      ...(own
        ? [
            { block: own, keep: true },
            { block: space(0), gap: 24, keep: true },
          ]
        : []),
      ...(paper.kind === "invoice" && counted
        ? invoicePieces(paper, k, counted, plan, report)
        : paper.kind === "receipt"
          ? paid(paper, k, plan.noBig ? null : bigs[paper.style.look], plan.narrow ?? false)
          : []),
    ];
    flow(
      pieces,
      (page) => ({ x: plan.x, y: page ? plan.top : start, w: plan.w, bottom: plan.bottom }),
      sheet,
    );
    sheets.forEach((on, i) => {
      if (mark) drawMark(on, plan.mark);
      if (sheets.length > 1)
        on.put(
          k.say(`${i + 1} / ${sheets.length}`, "fixed:page", {
            size: 11,
            color: GRAY,
            align: "right",
          }),
          plan.x,
          A4.h - (plan.mark?.bottom ?? 22) - 16.5,
          plan.w,
        );
    });
    return sheets.map((on) => on.page());
  };
}

function invoicePieces(
  paper: InvoicePaper,
  k: Kit,
  counted: Sums,
  plan: Plan,
  report: LetterReport,
): Piece[] {
  const { head, rows } = tablePieces(paper, k, counted, plan.w, report);
  const big = plan.noBig ? null : bigs[paper.style.look];
  const wide = Math.min(320, plan.w * 0.66);
  const sum = totals(paper, k, counted, big);
  const notes = k.say(tidy(paper.content.notes), "notes", { size: 13 });
  const beside = plan.w - wide - 24;
  // Long notes go on under the totals, where they have the whole width and all pages.
  const isLong = notes !== null && notes.height(beside, report) > 170;
  const below = plan.notesBelow || isLong;
  const pieces: Piece[] = [{ block: head, keep: true }];
  // The totals never stand alone on a page (TOOL-19): the last item stays with them.
  rows.forEach((block, i) => pieces.push({ block, head, keep: i === rows.length - 1 }));
  pieces.push({
    gap: 22,
    block: row(
      [
        {
          block: below || !notes ? null : stack(4, k.label("notes"), notes),
          w: { fr: 1 },
        },
        { block: sum, w: wide },
      ],
      { gap: 24 },
    ),
  });
  if (below && notes) {
    const lines = textLines(notes, plan.w, report);
    pieces.push({ block: k.label("notes"), gap: 28, keep: true });
    lines.forEach((block, i) => pieces.push({ block, gap: i ? 0 : 4 }));
  }
  return pieces;
}

/** Notes keep their paragraphs, but never whole pages of empty lines. */
const tidy = (notes: string) =>
  notes
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Two receipts on one page: a customer copy and a shop copy, with a line to cut along. */
function twoReceipts(
  paper: ReceiptPaper,
  logo: Picture | null,
  mark: boolean,
  report: LetterReport,
) {
  const on = new Sheet(A4.w, A4.h, report);
  const k = kit(paper, logo);
  const { content } = paper;
  const half = A4.h / 2;
  const [x, w] = [60, A4.w - 120];
  const counted = receiptSums(content);
  const pair = (name: Block | null, value: Names, under: Block | null = null): Block => {
    const words = fit(value.value, {
      face: k.serif ? "serif-700" : "sans-600",
      size: 13.5,
      smallest: 8,
      lines: 2,
      lead: 1.35,
      align: "right",
      color: INK,
      from: value.from,
    });
    return (
      box(
        row(
          [
            { block: atMost(name ?? space(0), 0.18), w: "auto" },
            {
              block: stack(1, words, under),
              w: { fr: 1 },
            },
          ],
          { gap: 12 },
        ) ?? space(18),
        { pad: [9, 0], bottom: thin(mix(k.color, 22)) },
      ) ?? space(0)
    );
  };
  const line = (name: InvoiceTitle, value: Names, under: Block | null = null) =>
    pair(k.title(name, { size: 13.5, color: GRAY, lead: 1.35 }), value, under);
  const details = k.small(short(content.details, 3), "details", 3, {
    size: 12.5,
    color: SOFT,
    align: "right",
    lead: 1.35,
  });
  const big = bigs[paper.style.look];
  const ink = big === "band" ? WHITE : INK;
  const right = stack(
    2,
    k.heading(28, { align: "right" }),
    k.number({ size: 14, align: "right" }),
    k.say(longDay(content.date), "date", { size: 13, color: SOFT, align: "right" }),
  );
  const amount = framed(
    row(
      [
        {
          block: k.loud(amountOf(counted.amount, content.currency), "amount", 36, {
            lines: 1,
            color: ink,
          }),
          w: { fr: 1 },
        },
        {
          block: k.say(amountInWords(counted.amount, content.currency), "fixed:words", {
            size: 13.5,
            lead: 1.4,
            color: ink,
          }),
          w: { fr: 1 },
        },
      ],
      { gap: 20, align: "middle" },
    ),
    k,
    big,
    big === "line" ? [12, 2] : [14, 22],
    12,
  );
  const lines = (
    [
      ["reason", content.reason, "reason"],
      ["way", content.way, "way"],
      ["reference", content.reference, "reference"],
    ] as const
  ).map(([name, value, from]) => (value.trim() ? line(name, { value, from }) : null));
  const kept = [
    content.from.trim() || details
      ? line("receivedFrom", { value: content.from, from: "from" }, details)
      : null,
    ...lines,
    ...content.lines.map(({ name, value }, i) =>
      value.trim()
        ? pair(k.say(name, `line:${i}:name`, { size: 13.5, color: GRAY, lead: 1.35 }), {
            value,
            from: `line:${i}:value`,
          })
        : null,
    ),
    leftLine(paper, line),
    content.receivedBy.trim()
      ? line("receivedBy", { value: content.receivedBy, from: "receivedBy" })
      : null,
  ].filter((block): block is Block => Boolean(block));
  const pairs = Array.from({ length: Math.ceil(kept.length / 2) }, (_, n) =>
    row(
      [
        { block: kept[2 * n] ?? null, w: { fr: 1 } },
        { block: kept[2 * n + 1] ?? null, w: { fr: 1 } },
      ],
      { gap: 40, align: "stretch" },
    ),
  );
  const all = stack(
    0,
    ends(k.brand({ logo: 48, size: 18 }), right),
    space(18),
    amount,
    space(10),
    ...pairs,
  );
  const foot = half - MARK_ROOM - 24;
  // Room for a signature above its line, also with the longest texts.
  const fitted = all && shrink(all, w, foot - 34 - 34, report);
  for (const [i, copy] of (["customerCopy", "shopCopy"] as const).entries()) {
    const top = i * half;
    on.put(fitted, x, top + 34, w);
    on.fill(rect(x, top + foot, 260, 1), INK);
    on.put(k.title("signature", { size: 13, color: GRAY }), x, top + foot + 4, 260);
    on.put(
      k.title(copy, { size: 13, weight: 700, color: k.color, align: "right" }),
      x + 280,
      top + foot + 4,
      w - 280,
    );
    if (mark) drawMark(on, { end: top + half, bottom: 12 });
  }
  on.stroke([MOVE, 0, half, LINE, A4.w, half], "#8a8a92", 1, { dash: [5, 4] });
  return on.page();
}

/** The own table in every design, cut out of the paper, to choose from. */
export function tableDraw(paper: InvoicePaper): Draw {
  return (report) => {
    const own = paper.content.items.filter((item) => !isEmptyItem(item));
    const items = own.length ? own : [{ name: "", quantity: "1", price: "0" }];
    // Three lines show best what a design does.
    const three = Array.from({ length: 3 }, (_, i) => items[i % items.length] ?? newItem());
    const drawn = invoiceTableList.map((table) => {
      const shown: InvoicePaper = {
        ...paper,
        style: { ...paper.style, table },
        content: { ...paper.content, items: three },
      };
      const { head, rows } = tablePieces(shown, kit(shown, null), sums(shown.content), 560, report);
      return stack(0, head, ...rows) ?? space(0);
    });
    const high = Math.max(...drawn.map((table) => table.height(560, report)));
    return drawn.map((table) => {
      const on = new Sheet(600, Math.min(high, 300) + 40, report);
      on.put(table, 20, 20, 560);
      return on.page();
    });
  };
}
