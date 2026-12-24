// Opens a file that was uploaded for the Business Hub and refuses what a visitor must not
// get: another kind of file under a good name, macros, links to other files, and anything
// that fetches from the internet. Server only. Nothing in the file is run or followed.
import { inflateSync } from "node:zlib";
import { HUB_XLSX, type HubFileType, type HubPictureType, MAX_HUB_BYTES } from "./hub";
import { decodeXml, openXlsx, SheetError } from "./xlsx-read";

/** What is wrong with the file; the message can be shown to the person. */
export class HubFileError extends Error {}

/** Unpacked, a workbook of 20 MB can be much larger. */
const MAX_UNPACKED = 80_000_000;

export type CheckedFile = {
  /** Names of people found in the file's properties, which every visitor could read. */
  names: string[];
};

const NOT_XLSX = "This is not an Excel workbook (.xlsx). Save it as .xlsx and upload it again.";

/** Parts of a workbook that a template of ours never has. */
const FORBIDDEN_PARTS: [RegExp, string][] = [
  [/vbaproject|vbadata|macrosheets\/|dialogsheets\/|customui/, "macros"],
  [/externallinks\//, "links to other files"],
  [/connections\.xml|querytables\/|webextensions\/|custommodel|xl\/model\//, "a data connection"],
  [/activex\/|embeddings\/|ctrlprops\//, "an embedded object or control"],
];

const refuse = (what: string) =>
  new HubFileError(`This file has ${what}. Remove it, save the file and upload it again.`);

/** Formulas that fetch something, start something or read another file. */
function forbiddenFormula(formula: string): string | null {
  const code = formula.replace(/"[^"]*"/g, '""');
  // [Book.xlsx]Sheet1!A1 and '[1]My sheet'!A1, not a table's column such as Payments[Amount].
  if (/\[[^[\]]+\][\w.]*!|'[^']*\[[^']*'!/.test(code)) return "links to other files";
  const calls = code.replace(/'[^']*'/g, "''");
  if (/\b(WEBSERVICE|IMAGE|RTD|STOCKHISTORY|SQL\.REQUEST)\s*\(/i.test(calls))
    return "a formula that uses the internet";
  if (/\b(CALL|EXEC|REGISTER|REGISTER\.ID)\s*\(|\|/i.test(calls))
    return "a formula that starts another program";
  return null;
}

function checkXlsx(data: Buffer): CheckedFile {
  if (data.length > 8 && data.readUInt32BE(0) === 0xd0cf11e0)
    throw new HubFileError(
      "This is an old Excel file or has a password. Save it as .xlsx without a password and upload it again.",
    );
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) throw new HubFileError(NOT_XLSX);

  const { names, read: open } = openXlsx(data, MAX_UNPACKED);
  const read = (name: string): string => {
    const text = open(name) ?? "";
    // Another encoding, a comment, CDATA or an entity would hide words from the checks below.
    // Excel writes none of these in the parts that are read here, and always UTF-8.
    if (
      text.includes("\0") ||
      text.includes("<!") ||
      /^\ufeff?<\?xml[^>]*encoding=["'](?!utf-8)/i.test(text)
    )
      throw new HubFileError(NOT_XLSX);
    return text;
  };

  const types = decodeXml(read("[content_types].xml"));
  if (/macroenabled|vbaproject/i.test(types)) throw refuse("macros");
  if (
    !names.includes("xl/workbook.xml") ||
    !types.includes("spreadsheetml.sheet.main+xml") ||
    !/<(?:\w+:)?workbook[\s>]/.test(read("xl/workbook.xml"))
  )
    throw new HubFileError(NOT_XLSX);

  for (const name of names)
    for (const [part, what] of FORBIDDEN_PARTS) if (part.test(name)) throw refuse(what);

  const people = new Set<string>();
  const addPerson = (text: string | undefined) => {
    const name = decodeXml(text ?? "").trim();
    if (name && !/^(corex\b.*|openpyxl|microsoft( office user)?|user|author)$/i.test(name))
      people.add(name);
  };

  for (const name of names) {
    if (name.endsWith(".rels")) {
      for (const [tag] of read(name).matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)) {
        const link = decodeXml(tag);
        if (!/TargetMode\s*=\s*["']\s*External/i.test(link)) continue;
        const target = /\sTarget\s*=\s*["']([^"']*)/i.exec(link)?.[1] ?? "";
        const isWebLink =
          /Type\s*=\s*["'][^"']*\/hyperlink["']/i.test(link) &&
          /^(https:\/\/|mailto:)/i.test(target);
        if (!isWebLink) throw refuse("links to other files");
      }
    } else if (/^xl\/(workbook|worksheets\/|tables\/|charts\/|chartsheets\/|pivot)/.test(name)) {
      if (!name.endsWith(".xml")) continue;
      const found = read(name).matchAll(
        /<(?:\w+:)?(?:f|formula|formula1|formula2|definedName|calculatedColumnFormula)(?:\s[^>]*)?>([^<]*)</g,
      );
      for (const [, formula] of found) {
        const problem = forbiddenFormula(decodeXml(formula ?? ""));
        if (problem) throw refuse(problem);
      }
    } else if (/^xl\/(comments|persons\/|threadedcomments\/)/.test(name)) {
      for (const [, author] of read(name).matchAll(/<(?:\w+:)?author>([^<]*)</g)) addPerson(author);
      for (const [, person] of read(name).matchAll(/displayName="([^"]*)"/g)) addPerson(person);
    }
  }

  const properties = read("docprops/core.xml") + read("docprops/app.xml");
  for (const [, person] of properties.matchAll(
    /<(?:\w+:)?(?:creator|lastModifiedBy|Manager|Company)>([^<]*)</g,
  ))
    addPerson(person);
  return { names: [...people] };
}

/** A PDF may write any letter of a name as a number: /J#53 is /JS. */
const plainNames = (text: string) =>
  text.replace(/#([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

function checkPdf(data: Buffer): CheckedFile {
  const text = data.toString("latin1");
  if (!text.startsWith("%PDF-") || !text.slice(-2048).includes("%%EOF"))
    throw new HubFileError("This is not a complete PDF file. Export it again and upload it.");
  // Outside the packed streams, plus the streams that hold objects themselves.
  let words = "";
  let at = 0;
  let left = MAX_UNPACKED;
  for (const match of text.matchAll(/stream\r?\n/g)) {
    if (match.index < at) continue;
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    if (end < 0) break;
    const before = text.slice(at, match.index);
    words += before;
    if (/\/ObjStm\b/.test(plainNames(before))) {
      try {
        const out = inflateSync(data.subarray(start, end), { maxOutputLength: left });
        left -= out.length;
        words += out.toString("latin1");
      } catch {
        throw new HubFileError("This PDF cannot be checked. Export it again and upload it.");
      }
    }
    at = end + "endstream".length;
  }
  words = plainNames(words + text.slice(at));
  if (/\/Encrypt\b/.test(words)) throw refuse("a password");
  if (/\/(JavaScript|JS|Launch|RichMedia|EmbeddedFiles?|SubmitForm|ImportData)\b/.test(words))
    throw refuse("a script, a form or another file inside");
  const author = /\/Author\s*\(([^()\\]{1,100})\)/.exec(words)?.[1]?.trim() ?? "";
  return { names: author && !/^corex\b/i.test(author) ? [author] : [] };
}

/** Throws a HubFileError when the file may not go on the website. */
export function checkHubFile(data: Buffer, type: HubFileType): CheckedFile {
  if (data.length === 0) throw new HubFileError("The file is empty.");
  if (data.length > MAX_HUB_BYTES) throw new HubFileError("Use a file of at most 20 MB.");
  if (type !== HUB_XLSX) return checkPdf(data);
  try {
    return checkXlsx(data);
  } catch (error) {
    if (error instanceof HubFileError) throw error;
    // Damaged or unpacks to far more than a workbook needs.
    if (error instanceof SheetError || error instanceof RangeError)
      throw new HubFileError(NOT_XLSX);
    throw error;
  }
}

/** The size of a PNG or JPG in pixels. Throws a HubFileError when it is something else. */
export function checkHubPicture(
  data: Buffer,
  type: HubPictureType,
): { width: number; height: number } {
  const size = type === "image/png" ? pngSize(data) : jpgSize(data);
  if (!size) throw new HubFileError("This is not a PNG or JPG picture.");
  if (size.width < 400 || size.height < 200)
    throw new HubFileError("This picture is too small. Use one at least 400 pixels wide.");
  if (size.width > 6000 || size.height > 6000)
    throw new HubFileError("This picture is too large. Use one at most 6000 pixels wide.");
  return size;
}

function pngSize(data: Buffer) {
  if (data.length < 33 || data.toString("latin1", 0, 8) !== "\x89PNG\r\n\x1a\n") return null;
  if (data.toString("latin1", 12, 16) !== "IHDR") return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

function jpgSize(data: Buffer) {
  if (data.length < 20 || data.readUInt16BE(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Start of frame: C0 to CF without C4, C8 and CC.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
    at += 2 + data.readUInt16BE(at + 2);
  }
  return null;
}
