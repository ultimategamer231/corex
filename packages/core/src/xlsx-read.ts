// Reads the first sheet of an Excel (.xlsx) file as text, for lists people bring in.
// Server only (node:zlib). The file comes from outside, so sizes and counts are limited
// and nothing in it is run or followed: no formulas, links or macros.
import { inflateRawSync } from "node:zlib";

/** A problem with the file itself; the message can be shown to the person. */
export class SheetError extends Error {}

const LIMITS = { bytes: 30_000_000, files: 2000, rows: 5000, columns: 60, cell: 2000 };
const NOT_EXCEL = "This is not an Excel file. Save it as .xlsx or .csv and try again.";

export type SheetRow = {
  /** The row number the person sees in Excel. */
  line: number;
  cells: string[];
};

/** The files inside a .xlsx, unpacked only when asked for; at most `maxBytes` in all. */
export function openXlsx(
  data: Buffer,
  maxBytes = LIMITS.bytes,
): { names: string[]; read: (name: string) => string | null } {
  // The list of files is at the end, before a comment of at most 65,535 bytes.
  let end = data.length - 22;
  const first = Math.max(0, end - 65_535);
  while (end >= first && data.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < first || end < 0) throw new SheetError(NOT_EXCEL);
  const count = data.readUInt16LE(end + 10);
  if (count > LIMITS.files) throw new SheetError(NOT_EXCEL);
  const files = new Map<string, { at: number; size: number; method: number }>();
  let at = data.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(at) !== 0x02014b50) throw new SheetError(NOT_EXCEL);
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength);
    files.set(name.replaceAll("\\", "/").toLowerCase(), {
      method: data.readUInt16LE(at + 10),
      size: data.readUInt32LE(at + 20),
      at: data.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  // Two parts with one name: Excel could open another one than was read here.
  if (files.size !== count) throw new SheetError(NOT_EXCEL);
  let left = maxBytes;
  const read = (name: string) => {
    const file = files.get(name.toLowerCase());
    if (!file) return null;
    const start = file.at + 30 + data.readUInt16LE(file.at + 26) + data.readUInt16LE(file.at + 28);
    const packed = data.subarray(start, start + file.size);
    if (left <= 0) throw new SheetError("This file is too large. Bring it in in parts.");
    let out: Buffer;
    try {
      out = file.method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: left });
    } catch (error) {
      if (error instanceof RangeError)
        throw new SheetError("This file is too large. Bring it in in parts.");
      throw new SheetError(NOT_EXCEL);
    }
    left -= out.length;
    return out.toString("utf8");
  };
  return { names: [...files.keys()], read };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXml(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/gi, (all, name: string) => {
      if (!name.startsWith("#")) return ENTITIES[name] ?? all;
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/_x000D_/g, "");
}

const attribute = (tag: string, name: string): string | null => {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1] ?? "") : null;
};

/** Each `<name ...>...</name>` or `<name .../>`; these never contain themselves in a sheet. */
function* elements(xml: string, name: string): Generator<{ tag: string; inner: string }> {
  const open = new RegExp(`<(?:[a-z0-9]+:)?${name}(?=[\\s/>])[^>]*>`, "gi");
  for (let match = open.exec(xml); match; match = open.exec(xml)) {
    const tag = match[0];
    if (tag.endsWith("/>")) {
      yield { tag, inner: "" };
      continue;
    }
    const prefix = /^<([a-z0-9]+:)/i.exec(tag)?.[1] ?? "";
    const close = xml.indexOf(`</${prefix}${name}>`, open.lastIndex);
    if (close < 0) return;
    yield { tag, inner: xml.slice(open.lastIndex, close) };
    open.lastIndex = close;
  }
}

/** The words of a text; its reading aids (rPh) are left out. */
function textOf(xml: string): string {
  let out = "";
  const plain = xml.includes("rPh") ? xml.replace(/<rPh[\s>][^]*?<\/rPh>/g, "") : xml;
  for (const { inner } of elements(plain, "t")) out += decodeXml(inner);
  return out;
}

function columnOf(ref: string | null): number | null {
  const letters = /^([A-Z]{1,3})\d+$/.exec(ref ?? "")?.[1];
  if (!letters) return null;
  let n = 0;
  for (const letter of letters) n = n * 26 + letter.charCodeAt(0) - 64;
  return n - 1;
}

/** The sheet that is first in the workbook, whatever its file is called. */
function firstSheet(read: (name: string) => string | null): string {
  const workbook = read("xl/workbook.xml");
  if (workbook === null) throw new SheetError(NOT_EXCEL);
  // Old Mac files count days from 1904: every date would be four years off.
  for (const { tag } of elements(workbook, "workbookPr"))
    if (/^(1|true)$/.test(attribute(tag, "date1904") ?? ""))
      throw new SheetError("Save this file as .csv first. Its dates are kept in an old way.");
  const [sheet] = elements(workbook, "sheet");
  const id = sheet ? attribute(sheet.tag, "[a-z]+:id") : null;
  for (const { tag } of elements(read("xl/_rels/workbook.xml.rels") ?? "", "Relationship")) {
    if (attribute(tag, "Id") !== id) continue;
    const target = attribute(tag, "Target") ?? "";
    const xml = read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (xml !== null) return xml;
  }
  const fallback = read("xl/worksheets/sheet1.xml");
  if (fallback === null) throw new SheetError(NOT_EXCEL);
  return fallback;
}

/**
 * The rows with something in them. Every cell is text: numbers as Excel stores them, so a
 * date is a number of days (see `excelDate`).
 */
export function readXlsx(data: Buffer): SheetRow[] {
  // Old .xls files and files with a password have another start.
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) throw new SheetError(NOT_EXCEL);
  try {
    const { read } = openXlsx(data);
    const shared: string[] = [];
    for (const { inner } of elements(read("xl/sharedStrings.xml") ?? "", "si"))
      shared.push(textOf(inner));
    const rows: SheetRow[] = [];
    let line = 0;
    for (const row of elements(firstSheet(read), "row")) {
      line = Number(attribute(row.tag, "r")) || line + 1;
      const cells: string[] = [];
      let at = 0;
      for (const { tag, inner } of elements(row.inner, "c")) {
        at = columnOf(attribute(tag, "r")) ?? at;
        if (at >= LIMITS.columns) break;
        const type = attribute(tag, "t");
        const [value] = elements(inner, "v");
        const raw = decodeXml(value?.inner ?? "");
        let text = raw;
        if (type === "s") text = shared[Number(raw)] ?? "";
        else if (type === "inlineStr") text = textOf(inner);
        else if (type === "e") text = "";
        // 2.31770001234E11: a phone number that Excel took for a number.
        else if (type !== "str" && raw && Number.isFinite(Number(raw))) text = String(Number(raw));
        while (cells.length < at) cells.push("");
        cells[at] = text.replace(/\s+/g, " ").trim().slice(0, LIMITS.cell);
        at += 1;
      }
      if (cells.some((c) => c !== "")) rows.push({ line, cells });
      if (rows.length > LIMITS.rows)
        throw new SheetError("This file has more than 5,000 rows. Bring it in in parts.");
    }
    return rows;
  } catch (error) {
    // A damaged file points outside itself.
    if (error instanceof SheetError) throw error;
    throw new SheetError(NOT_EXCEL);
  }
}

/** Excel's number of days as a date: 45000 is 2023-03-15. Null when it cannot be one. */
export function excelDate(value: string): string | null {
  const days = Number(value);
  if (!/^\d{1,5}(\.\d+)?$/.test(value) || days < 61 || days > 73_050) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(days) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
