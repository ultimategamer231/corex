// Makes the PDF of a quote or invoice on the device, without internet: the paper is drawn on a
// canvas, page by page, and put into a small PDF as pictures. With internet the server makes a
// PDF with real text (packages/pdf). Only for the browser.
import type { BusinessPaper, PaperTable } from "@corex/pdf/business-paper";
import { darkEnough, inkOn } from "@corex/pdf/paper-colors";

/** In points, as in the PDF. */
const SIZES = { A4: [595, 842], A5: [420, 595] } as const;
/** Dots for each point: sharp on paper, and still small enough to send. */
const DOTS = 2.5;
const EDGE = 42;
const INK = "#1c1c1c";
const SOFT = "#565656";
const LINE = "#d4d4d4";
const WRONG = "#a01818";

type Style = { size?: number; bold?: boolean; color?: string; right?: boolean };
type Page = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

class Sheet {
  pages: Page[] = [];
  y: number = EDGE;
  readonly width: number;
  readonly height: number;
  private readonly font = getComputedStyle(document.body).fontFamily || "sans-serif";

  constructor(size: keyof typeof SIZES) {
    [this.width, this.height] = SIZES[size];
    this.next();
  }
  get page(): Page {
    const page = this.pages.at(-1);
    if (!page) throw new Error("The paper has no page");
    return page;
  }
  get inner(): number {
    return this.width - 2 * EDGE;
  }
  next() {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(this.width * DOTS);
    canvas.height = Math.round(this.height * DOTS);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot draw");
    ctx.scale(DOTS, DOTS);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.textBaseline = "top";
    this.pages.push({ canvas, ctx });
    this.y = EDGE;
  }
  /** Goes on with a new page when so much does not fit any more. Room for the line at the foot. */
  room(height: number): boolean {
    if (this.y + height <= this.height - EDGE - 14) return false;
    this.next();
    return true;
  }
  private use({ size = 9.5, bold = false, color = INK }: Style) {
    const { ctx } = this.page;
    ctx.font = `${bold ? 700 : 400} ${size}px ${this.font}`;
    ctx.fillStyle = color;
    return ctx;
  }
  wrap(text: string, width: number, style: Style): string[] {
    const ctx = this.use(style);
    return text.split("\n").flatMap((part) => {
      const lines: string[] = [];
      let line = "";
      for (const word of part.split(" ")) {
        const longer = line ? `${line} ${word}` : word;
        if (ctx.measureText(longer).width <= width) {
          line = longer;
          continue;
        }
        if (line) lines.push(line);
        line = word;
        // A word that is wider than its place is cut.
        while (ctx.measureText(line).width > width && line.length > 1) {
          let fits = line.length - 1;
          while (fits > 1 && ctx.measureText(line.slice(0, fits)).width > width) fits -= 1;
          lines.push(line.slice(0, fits));
          line = line.slice(fits);
        }
      }
      return [...lines, line];
    });
  }
  /** Writes at a place and returns how high it is. */
  text(text: string, x: number, y: number, width: number, style: Style = {}): number {
    const lines = this.wrap(text, width, style);
    const ctx = this.use(style);
    const high = (style.size ?? 9.5) * 1.42;
    ctx.textAlign = style.right ? "right" : "left";
    lines.forEach((line, i) => ctx.fillText(line, style.right ? x + width : x, y + i * high));
    return lines.length * high;
  }
  /** The line at the bottom of a page: who it is from, and which page it is. */
  foot({ ctx }: Page, left: string, right: string) {
    const y = this.height - EDGE;
    ctx.font = `8px ${this.font}`;
    ctx.fillStyle = SOFT;
    ctx.textAlign = "left";
    ctx.fillText(left, EDGE, y);
    ctx.textAlign = "right";
    ctx.fillText(right, this.width - EDGE, y);
  }
  rule(y: number, color = LINE, thick = 0.6) {
    const { ctx } = this.page;
    ctx.fillStyle = color;
    ctx.fillRect(EDGE, y, this.inner, thick);
  }
  box(x: number, y: number, width: number, height: number, color: string, filled = true) {
    const { ctx } = this.page;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 4);
    if (filled) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

async function pictureOf(address: string | null): Promise<HTMLImageElement | null> {
  if (!address) return null;
  const picture = new Image();
  picture.src = address;
  return picture.decode().then(
    () => picture,
    () => null,
  );
}

async function head(sheet: Sheet, paper: BusinessPaper) {
  const logo = await pictureOf(paper.logo);
  const band = paper.layout === "band";
  const plain = paper.layout === "plain";
  const ink = band ? inkOn(paper.color) : INK;
  const half = sheet.inner * 0.58;
  const top = sheet.y;
  const size = logo && Math.min(46 / logo.naturalHeight, 110 / logo.naturalWidth);
  const wide = logo && size ? logo.naturalWidth * size : 0;
  const x = EDGE + (wide ? wide + 12 : 0);
  const lines = paper.seller.lines.map((l) => sheet.wrap(l, half - wide, { size: 8.5 }).length);
  const height = Math.max(46, 19 + lines.reduce((a, b) => a + b, 0) * 12.1);
  if (band) {
    const { ctx } = sheet.page;
    ctx.fillStyle = paper.color;
    ctx.fillRect(0, 0, sheet.width, top + height + 16);
  }
  if (logo && size) {
    if (band) sheet.box(EDGE - 4, top - 4, wide + 8, logo.naturalHeight * size + 8, "#fff");
    sheet.page.ctx.drawImage(logo, EDGE, top, wide, logo.naturalHeight * size);
  }
  let y =
    top + sheet.text(paper.seller.name, x, top, half - wide, { size: 13, bold: true, color: ink });
  for (const line of paper.seller.lines)
    y += sheet.text(line, x, y, half - wide, { size: 8.5, color: band ? ink : SOFT });
  const right = { x: EDGE + half + 10, width: sheet.inner - half - 10 };
  const title = { size: 21, bold: true, color: band ? ink : plain ? INK : darkEnough(paper.color) };
  const at =
    top + sheet.text(paper.title, right.x, top - 3, right.width, { ...title, right: true });
  if (paper.number)
    sheet.text(paper.number, right.x, at, right.width, {
      size: 11,
      bold: true,
      right: true,
      color: ink,
    });
  sheet.y = Math.max(y, at + 16) + (band ? 34 : 24);
  if (plain) sheet.rule(sheet.y - 12, INK);
}

function people(sheet: Sheet, paper: BusinessPaper) {
  if (paper.stamp) {
    const text = [paper.stamp.text, paper.stamp.reason].filter(Boolean).join(": ");
    const color = paper.stamp.wrong ? WRONG : INK;
    const [first = ""] = sheet.wrap(text, sheet.inner - 20, { bold: true });
    const wide = sheet.page.ctx.measureText(first).width;
    sheet.box(EDGE, sheet.y, wide + 20, 21, color, false);
    sheet.text(first, EDGE + 10, sheet.y + 4.5, sheet.inner, { bold: true, color });
    sheet.y += 34;
  }
  const half = sheet.inner / 2 - 10;
  let y = sheet.y + sheet.text(paper.buyer.label, EDGE, sheet.y, half, { size: 8.5, color: SOFT });
  y += sheet.text(paper.buyer.name, EDGE, y, half, { bold: true });
  for (const line of paper.buyer.lines) y += sheet.text(line, EDGE, y, half, { color: SOFT });
  let f = sheet.y;
  const x = EDGE + half + 20;
  for (const [label, value] of paper.facts) {
    sheet.text(label, x, f, half * 0.45, { color: SOFT });
    f += sheet.text(value, x + half * 0.45, f, half * 0.55, { right: true });
  }
  sheet.y = Math.max(y, f) + 20;
}

function table(sheet: Sheet, { title, columns, rows, foot }: PaperTable) {
  const all = columns.reduce((sum, c) => sum + c.width, 0);
  let x = EDGE;
  const places = columns.map((c) => {
    const width = (c.width / all) * sheet.inner;
    const place = { x, width: width - (c.numeric ? 0 : 8), right: c.numeric };
    x += width;
    return place;
  });
  const heading = () => {
    if (title) sheet.y += sheet.text(title, EDGE, sheet.y, sheet.inner, { bold: true }) + 4;
    const high = Math.max(
      ...columns.map((c, i) => {
        const p = places[i] ?? { x: 0, width: 0 };
        return sheet.text(c.label, p.x, sheet.y, p.width, {
          ...p,
          size: 8.5,
          bold: true,
          color: SOFT,
        });
      }),
    );
    sheet.y += high + 4;
    sheet.rule(sheet.y, INK, 0.8);
    sheet.y += 6;
  };
  const row = (cells: string[], note: string | null | undefined, bold: boolean) => {
    const lines = cells.map((c, i) => sheet.wrap(c, places[i]?.width ?? 0, { bold }).length);
    const under = note ? sheet.wrap(note, places[0]?.width ?? 0, { size: 8.5 }).length * 12.1 : 0;
    const high = Math.max((lines[0] ?? 1) * 13.5 + under, ...lines.map((n) => n * 13.5));
    if (sheet.room(high + 12)) heading();
    cells.forEach((c, i) => {
      const p = places[i];
      if (p) sheet.text(c, p.x, sheet.y, p.width, { bold, right: p.right });
    });
    if (note)
      sheet.text(note, EDGE, sheet.y + (lines[0] ?? 1) * 13.5, places[0]?.width ?? 0, {
        size: 8.5,
        color: SOFT,
      });
    sheet.y += high + 5;
    sheet.rule(sheet.y);
    sheet.y += 6;
  };
  sheet.room(60);
  heading();
  for (const r of rows) row(r.cells, r.note, false);
  if (foot) row(foot, null, true);
  sheet.y += 8;
}

function sums(sheet: Sheet, paper: BusinessPaper) {
  const width = Math.min(250, sheet.inner);
  const x = EDGE + sheet.inner - width;
  for (const { label, value, strong } of paper.totals) {
    sheet.room(16);
    const style = { bold: strong, color: strong ? INK : SOFT };
    const high = sheet.text(label, x, sheet.y, width * 0.58, style);
    sheet.text(value, x + width * 0.58, sheet.y, width * 0.42, { ...style, right: true });
    sheet.y += high + 2;
  }
  if (!paper.box) return;
  const plain = paper.layout === "plain";
  const color = plain ? INK : inkOn(paper.color);
  sheet.y += 6;
  sheet.room(34);
  sheet.box(x, sheet.y, width, 30, plain ? INK : paper.color, !plain);
  sheet.text(paper.box.label, x + 11, sheet.y + 8.5, width * 0.45, { bold: true, color });
  const value = { size: 14, bold: true, color, right: true };
  sheet.text(paper.box.value, x + width * 0.4, sheet.y + 6, width * 0.6 - 11, value);
  sheet.y += 44;
}

function rest(sheet: Sheet, paper: BusinessPaper) {
  if (paper.pay) {
    const each = sheet.inner / 3;
    const high = Math.max(...paper.pay.ways.map((w) => 14 + w.lines.length * 27));
    sheet.room(high + 60);
    sheet.rule(sheet.y);
    sheet.y += 12;
    sheet.y += sheet.text(paper.pay.title, EDGE, sheet.y, sheet.inner, { bold: true }) + 4;
    for (let i = 0; i < paper.pay.ways.length; i += 3) {
      const row = paper.pay.ways.slice(i, i + 3);
      if (i > 0) sheet.room(high);
      const ends = row.map((way, n) => {
        const x = EDGE + n * each;
        let y = sheet.y + sheet.text(way.title, x, sheet.y, each - 12, { bold: true });
        for (const line of way.lines) y += sheet.text(line, x, y, each - 12, { color: SOFT });
        return y;
      });
      sheet.y = Math.max(...ends) + 8;
    }
    sheet.y += sheet.text(paper.pay.reference, EDGE, sheet.y, sheet.inner) + 8;
  }
  paper.words.forEach((words, i) => {
    const color = i > 0 ? SOFT : INK;
    for (const line of sheet.wrap(words, sheet.inner, {})) {
      sheet.room(14);
      sheet.y += sheet.text(line, EDGE, sheet.y, sheet.inner, { color });
    }
    sheet.y += 6;
  });
}

const jpegOf = (canvas: HTMLCanvasElement) =>
  new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
        else reject(new Error("The page could not be drawn"));
      },
      "image/jpeg",
      0.9,
    );
  });

export async function paperPdf(paper: BusinessPaper, name: string): Promise<File> {
  await document.fonts.ready;
  const sheet = new Sheet(paper.size);
  await head(sheet, paper);
  people(sheet, paper);
  for (const t of paper.tables) table(sheet, t);
  sums(sheet, paper);
  rest(sheet, paper);
  const pictures: Picture[] = [];
  for (const [i, page] of sheet.pages.entries()) {
    const { width, height } = page.canvas;
    const of = sheet.pages.length > 1 ? paper.page(i + 1, sheet.pages.length) : "";
    sheet.foot(page, paper.foot, of);
    pictures.push({ width, height, jpeg: await jpegOf(page.canvas) });
  }
  const bytes = pdfOf(pictures, sheet.width, sheet.height);
  return new File([bytes], name, { type: "application/pdf" });
}

export type Picture = { width: number; height: number; jpeg: Uint8Array };

/** A PDF whose pages are pictures. */
export function pdfOf(pictures: Picture[], width: number, height: number): Uint8Array<ArrayBuffer> {
  const encode = new TextEncoder();
  const parts: Uint8Array[] = [];
  const starts: number[] = [];
  let length = 0;
  const add = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encode.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string, stream?: string | Uint8Array) => {
    starts.push(length);
    add(`${starts.length} 0 obj\n${body}\n`);
    if (stream !== undefined) {
      add("stream\n");
      add(stream);
      add("\nendstream\n");
    }
    add("endobj\n");
  };
  add("%PDF-1.4\n");
  const kids = pictures.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Count ${pictures.length} /Kids [${kids}] >>`);
  pictures.forEach(({ width: w, height: h, jpeg }, i) => {
    const at = 3 + i * 3;
    const draw = `q ${width} 0 0 ${height} 0 0 cm /P Do Q`;
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${at + 1} 0 R /Resources << /XObject << /P ${at + 2} 0 R >> >> >>`,
    );
    object(`<< /Length ${draw.length} >>`, draw);
    object(
      `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
      jpeg,
    );
  });
  const table = length;
  const entries = starts.map((s) => `${String(s).padStart(10, "0")} 00000 n \n`).join("");
  add(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${entries}`);
  add(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const all = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
