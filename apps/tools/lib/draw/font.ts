// Reads the font files in public/fonts (scripts/make-fonts.py): which letter has which
// shape and width. Only for these files, never for a font from outside.
import { CLOSE, LINE, MOVE, type Path, QUAD } from "./path";

export type Font = {
  name: string;
  /** Units of one em; widths and shapes are in these units, with y pointing up. */
  em: number;
  ascent: number;
  descent: number;
  capHeight: number;
  glyphs: number;
  glyphOf(char: number): number | undefined;
  width(glyph: number): number;
  kern(left: number, right: number): number;
  outline(glyph: number): Path;
  /** The file with only these shapes left, for a PDF. Shapes keep their numbers. */
  only(glyphs: Set<number>): Uint8Array<ArrayBuffer>;
};

type Table = { at: number; length: number };

export function readFont(file: ArrayBuffer): Font {
  const view = new DataView(file);
  const tables = new Map<string, Table>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(...new Uint8Array(file, at, 4));
    tables.set(tag, { at: view.getUint32(at + 8), length: view.getUint32(at + 12) });
  }
  const table = (tag: string): Table => {
    const found = tables.get(tag);
    if (!found) throw new Error(`The font file has no ${tag} table`);
    return found;
  };
  const head = table("head").at;
  const hhea = table("hhea").at;
  const hmtx = table("hmtx").at;
  const loca = table("loca").at;
  const glyf = table("glyf").at;
  const glyphs = view.getUint16(table("maxp").at + 4);
  const widths = view.getUint16(hhea + 34);
  const longLoca = view.getInt16(head + 50) === 1;
  const placeOf = (glyph: number) =>
    glyf + (longLoca ? view.getUint32(loca + glyph * 4) : view.getUint16(loca + glyph * 2) * 2);

  const chars = readCmap(view, table("cmap").at);
  const pairs = tables.has("kern") ? readKern(view, table("kern").at) : new Map<number, number>();
  const outlines = new Map<number, Path>();

  function outline(glyph: number): Path {
    const known = outlines.get(glyph);
    if (known) return known;
    const [from, to] = [placeOf(glyph), placeOf(glyph + 1)];
    const path = to > from ? readGlyph(view, from, outline) : [];
    outlines.set(glyph, path);
    return path;
  }

  function parts(glyph: number, found: Set<number>) {
    if (found.has(glyph) || glyph >= glyphs) return;
    found.add(glyph);
    const at = placeOf(glyph);
    if (placeOf(glyph + 1) > at && view.getInt16(at) < 0)
      for (const part of compositeParts(view, at)) parts(part.glyph, found);
  }

  return {
    name: readName(view, table("name").at),
    em: view.getUint16(head + 18),
    ascent: view.getInt16(hhea + 4),
    descent: -view.getInt16(hhea + 6),
    capHeight: view.getInt16(table("OS/2").at + 88),
    glyphs,
    glyphOf: (char) => chars.get(char),
    width: (glyph) => view.getUint16(hmtx + Math.min(glyph, widths - 1) * 4),
    kern: (left, right) => pairs.get(left * 65536 + right) ?? 0,
    outline,
    only(wanted) {
      const kept = new Set<number>();
      parts(0, kept);
      for (const glyph of wanted) parts(glyph, kept);
      const shapes: Uint8Array[] = [];
      const newLoca = new DataView(new ArrayBuffer((glyphs + 1) * 4));
      let size = 0;
      for (let glyph = 0; glyph < glyphs; glyph++) {
        newLoca.setUint32(glyph * 4, size);
        if (!kept.has(glyph)) continue;
        const at = placeOf(glyph);
        const shape = new Uint8Array(file, at, placeOf(glyph + 1) - at);
        shapes.push(shape);
        size += (shape.length + 3) & ~3;
      }
      newLoca.setUint32(glyphs * 4, size);
      const newGlyf = new Uint8Array(size);
      let at = 0;
      for (const shape of shapes) {
        newGlyf.set(shape, at);
        at += (shape.length + 3) & ~3;
      }
      const copy = (tag: string) =>
        new Uint8Array(file.slice(table(tag).at, table(tag).at + table(tag).length));
      const newHead = copy("head");
      new DataView(newHead.buffer).setInt16(50, 1);
      return writeFont([
        ["glyf", newGlyf],
        ["head", newHead],
        ["hhea", copy("hhea")],
        ["hmtx", copy("hmtx")],
        ["loca", new Uint8Array(newLoca.buffer)],
        ["maxp", copy("maxp")],
      ]);
    },
  };
}

function readName(view: DataView, at: number): string {
  const strings = at + view.getUint16(at + 4);
  for (let i = 0; i < view.getUint16(at + 2); i++) {
    const record = at + 6 + i * 12;
    if (view.getUint16(record + 6) !== 6) continue;
    let name = "";
    for (let c = 0; c < view.getUint16(record + 8); c += 2)
      name += String.fromCharCode(view.getUint16(strings + view.getUint16(record + 10) + c));
    return name;
  }
  return "CorexFont";
}

function readCmap(view: DataView, at: number): Map<number, number> {
  const chars = new Map<number, number>();
  for (let i = 0; i < view.getUint16(at + 2); i++) {
    const table = at + view.getUint32(at + 4 + i * 8 + 4);
    if (view.getUint16(table) !== 4) continue;
    const count = view.getUint16(table + 6) / 2;
    const [ends, starts] = [table + 14, table + 16 + count * 2];
    const [deltas, ranges] = [starts + count * 2, starts + count * 4];
    for (let s = 0; s < count; s++) {
      const [start, end] = [view.getUint16(starts + s * 2), view.getUint16(ends + s * 2)];
      const [delta, range] = [view.getUint16(deltas + s * 2), view.getUint16(ranges + s * 2)];
      for (let c = start; c <= end && c < 0xffff; c++) {
        const found = range
          ? view.getUint16(ranges + s * 2 + range + (c - start) * 2)
          : (c + delta) & 0xffff;
        const glyph = range && found ? (found + delta) & 0xffff : found;
        if (glyph) chars.set(c, glyph);
      }
    }
  }
  return chars;
}

function readKern(view: DataView, at: number): Map<number, number> {
  const pairs = new Map<number, number>();
  const count = view.getUint16(at + 4 + 6);
  for (let i = 0; i < count; i++) {
    const pair = at + 4 + 14 + i * 6;
    pairs.set(view.getUint16(pair) * 65536 + view.getUint16(pair + 2), view.getInt16(pair + 4));
  }
  return pairs;
}

type Part = { glyph: number; dx: number; dy: number; matrix: [number, number, number, number] };

function compositeParts(view: DataView, start: number): Part[] {
  const parts: Part[] = [];
  let at = start + 10;
  for (;;) {
    const flags = view.getUint16(at);
    const glyph = view.getUint16(at + 2);
    at += 4;
    const words = (flags & 1) !== 0;
    const dx = words ? view.getInt16(at) : view.getInt8(at);
    const dy = words ? view.getInt16(at + 2) : view.getInt8(at + 1);
    at += words ? 4 : 2;
    const scale = () => {
      const value = view.getInt16(at) / 16384;
      at += 2;
      return value;
    };
    const matrix: Part["matrix"] = [1, 0, 0, 1];
    if (flags & 8) matrix[0] = matrix[3] = scale();
    else if (flags & 0x40) [matrix[0], matrix[3]] = [scale(), scale()];
    else if (flags & 0x80)
      [matrix[0], matrix[1], matrix[2], matrix[3]] = [scale(), scale(), scale(), scale()];
    parts.push({ glyph, dx, dy, matrix });
    if (!(flags & 0x20)) return parts;
  }
}

function readGlyph(view: DataView, start: number, outline: (glyph: number) => Path): Path {
  const contours = view.getInt16(start);
  if (contours < 0)
    return compositeParts(view, start).flatMap(({ glyph, dx, dy, matrix: [a, b, c, d] }) => {
      const path = [...outline(glyph)];
      for (let i = 0; i < path.length;) {
        const count = path[i] === CLOSE ? 0 : path[i] === QUAD ? 4 : 2;
        for (let p = i + 1; p <= i + count; p += 2) {
          const [x, y] = [path[p] ?? 0, path[p + 1] ?? 0];
          path[p] = a * x + c * y + dx;
          path[p + 1] = b * x + d * y + dy;
        }
        i += count + 1;
      }
      return path;
    });

  const ends = Array.from({ length: contours }, (_, i) => view.getUint16(start + 10 + i * 2));
  const count = (ends.at(-1) ?? -1) + 1;
  let at = start + 10 + contours * 2;
  at += 2 + view.getUint16(at);
  const flags: number[] = [];
  while (flags.length < count) {
    const flag = view.getUint8(at++);
    flags.push(flag);
    if (flag & 8) for (let again = view.getUint8(at++); again > 0; again--) flags.push(flag);
  }
  const axis = (short: number, same: number) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & short) value += (flag & same ? 1 : -1) * view.getUint8(at++);
      else if (!(flag & same)) {
        value += view.getInt16(at);
        at += 2;
      }
      return value;
    });
  };
  const xs = axis(2, 16);
  const ys = axis(4, 32);

  const path: Path = [];
  let first = 0;
  for (const last of ends) {
    const points = Array.from({ length: last - first + 1 }, (_, i) => ({
      x: xs[first + i] ?? 0,
      y: ys[first + i] ?? 0,
      on: ((flags[first + i] ?? 0) & 1) === 1,
    }));
    first = last + 1;
    if (points.length < 2) continue;
    // Between two control points lies a point of the line that the file leaves out.
    const full = points.flatMap((point, i) => {
      const next = points[(i + 1) % points.length] ?? point;
      return point.on || next.on
        ? [point]
        : [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2, on: true }];
    });
    const begin = full.findIndex((point) => point.on);
    const turned = [...full.slice(begin), ...full.slice(0, begin)];
    const origin = turned[0];
    if (!origin) continue;
    path.push(MOVE, origin.x, origin.y);
    for (let i = 1; i < turned.length; i++) {
      const point = turned[i] ?? origin;
      if (point.on) path.push(LINE, point.x, point.y);
      else {
        const end = turned[i + 1] ?? origin;
        path.push(QUAD, point.x, point.y, end.x, end.y);
        i++;
      }
    }
    path.push(CLOSE);
  }
  return path;
}

function writeFont(tables: [string, Uint8Array][]): Uint8Array<ArrayBuffer> {
  const start = 12 + tables.length * 16;
  const size = tables.reduce((sum, [, data]) => sum + ((data.length + 3) & ~3), start);
  const file = new Uint8Array(size);
  const view = new DataView(file.buffer);
  const power = Math.floor(Math.log2(tables.length));
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  view.setUint16(6, 2 ** power * 16);
  view.setUint16(8, power);
  view.setUint16(10, tables.length * 16 - 2 ** power * 16);
  let at = start;
  tables.forEach(([tag, data], i) => {
    file.set(data, at);
    let sum = 0;
    for (let p = at; p < at + data.length; p += 4) sum = (sum + view.getUint32(p)) >>> 0;
    for (let c = 0; c < 4; c++) file[12 + i * 16 + c] = tag.charCodeAt(c);
    view.setUint32(12 + i * 16 + 4, sum);
    view.setUint32(12 + i * 16 + 8, at);
    view.setUint32(12 + i * 16 + 12, data.length);
    at += (data.length + 3) & ~3;
  });
  return file;
}
