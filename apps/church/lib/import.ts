// Members from an Excel or CSV list, as churches keep them: any column names, any order.
// What cannot be read is left out and said, never guessed.
import { parseCsv } from "@corex/core/csv";
import { phoneE164 } from "@corex/core/phone";
import { excelDate, readXlsx, SheetError, type SheetRow } from "@corex/core/xlsx-read";
import type { ImportField } from "./import-fields";
import { tidyName } from "./names";

export type DateOrder = "day" | "month";
export const MAX_ROWS = 2000;
export const MAX_FILE_BYTES = 3_000_000;

export type ImportRow = {
  line: number;
  first_name: string;
  last_name: string;
  phone: string | null;
  gender: "female" | "male" | null;
  birth_date: string | null;
  address: string | null;
  joined_on: string | null;
  departments: string[];
};
/** Something that could not be read. `left_out`: the whole row stays behind. */
export type ImportNote = { line: number; message: string; left_out: boolean };

export type Sheet = { header: string[]; rows: SheetRow[] };

/** Excel on Windows still saves CSV files in the old Windows letters. */
function textOf(data: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

/** The first row with at least two filled cells holds the column names. */
export function readSheet(name: string, data: Buffer): Sheet {
  let all: SheetRow[];
  if (/\.csv$/i.test(name)) {
    try {
      all = parseCsv(textOf(data));
    } catch {
      throw new SheetError("This file could not be read. Save it again as .xlsx or .csv.");
    }
  } else all = readXlsx(data);
  const at = all.findIndex((r) => r.cells.filter(Boolean).length >= 2);
  const header = all[at];
  if (!header) throw new SheetError("No list was found in this file.");
  const rows = all.slice(at + 1);
  if (rows.length === 0) throw new SheetError("The file has column names but nobody in it.");
  if (rows.length > MAX_ROWS)
    throw new SheetError("Bring in at most 2,000 people at a time. Split the file and try again.");
  return { header: header.cells, rows };
}

const GUESSES: [RegExp, ImportField][] = [
  [/first ?name|given|fore ?name/, "first_name"],
  [/last ?name|sur ?name|family ?name/, "last_name"],
  [/^(full ?|member('?s)? ?)?names?$|name of member/, "full_name"],
  [/phone|mobile|cell|contact|whats ?app|tel/, "phone"],
  [/sex|gender/, "gender"],
  [/birth|\bdob\b|\bd\.o\.b/, "birth_date"],
  [/address|location|community|residence/, "address"],
  [/join|since|member ?ship date|date of membership/, "joined_on"],
  [/department|ministry|group|auxiliary/, "departments"],
];

/** What each column probably is; null where nothing fits. No field is used twice. */
export function guessColumns(header: string[]): (ImportField | null)[] {
  const used = new Set<ImportField>();
  return header.map((name) => {
    const text = name.toLowerCase().replace(/[_-]+/g, " ").trim();
    const field = GUESSES.find(([test, f]) => !used.has(f) && test.test(text))?.[1] ?? null;
    if (field) used.add(field);
    return field;
  });
}

const DATE = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})$/;

/**
 * Whether 03/04/2019 is in April or in March: known when any date in the file has a
 * number above 12. "ask" when the file does not say.
 */
export function dateOrder(values: string[]): DateOrder | "ask" | null {
  let day = false;
  let month = false;
  let seen = false;
  for (const value of values) {
    const match = DATE.exec(value);
    if (!match) continue;
    seen = true;
    if (Number(match[1]) > 12) day = true;
    if (Number(match[2]) > 12) month = true;
  }
  if (!seen) return null;
  if (day === month) return "ask";
  return day ? "day" : "month";
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

export function parseDate(value: string, order: DateOrder, today: string): string | null {
  const number = excelDate(value);
  // A year alone is a number too, but not a date.
  if (number && !/^(19|20)\d\d$/.test(value)) return number;
  let year = "";
  let month = 0;
  let day = 0;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(value);
  const plain = DATE.exec(value);
  const words =
    /^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(value) ??
    /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(value);
  if (iso) [year, month, day] = [iso[1] ?? "", Number(iso[2]), Number(iso[3])];
  else if (plain) {
    const [a, b] = [Number(plain[1]), Number(plain[2])];
    [day, month] = order === "day" ? [a, b] : [b, a];
    year = plain[3] ?? "";
    // 85 is 1985 and 19 is 2019: never a year still to come.
    if (year.length === 2)
      year = Number(`20${year}`) > Number(today.slice(0, 4)) ? `19${year}` : `20${year}`;
  } else if (words) {
    const [name, number_] = /^\d/.test(words[1] ?? "")
      ? [words[2], words[1]]
      : [words[1], words[2]];
    month = MONTHS.indexOf((name ?? "").slice(0, 3).toLowerCase()) + 1;
    day = Number(number_);
    year = words[3] ?? "";
  }
  const date = new Date(Date.UTC(Number(year), month - 1, day));
  if (!year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

const GENDER: Record<string, ImportRow["gender"]> = {
  f: "female",
  female: "female",
  woman: "female",
  girl: "female",
  m: "male",
  male: "male",
  man: "male",
  boy: "male",
};

/** Two numbers in one cell: the first that can be a phone number. */
function firstPhone(value: string): string | null {
  for (const part of value.split(/[/,;|&]| or | and /i)) {
    const phone = /[a-z]/i.test(part) ? null : phoneE164(part);
    if (phone) return phone;
  }
  return null;
}

/** Turns the rows into people. `columns` says what each column is. */
export function readPeople(
  sheet: Sheet,
  columns: (ImportField | null)[],
  order: DateOrder,
  today: string,
): { people: ImportRow[]; notes: ImportNote[] } {
  const at = (field: ImportField) => columns.indexOf(field);
  const people: ImportRow[] = [];
  const notes: ImportNote[] = [];
  const seen = new Map<string, number>();
  for (const { line, cells } of sheet.rows) {
    const cell = (field: ImportField) => (at(field) < 0 ? "" : (cells[at(field)] ?? "").trim());
    const note = (message: string, left_out = false) => notes.push({ line, message, left_out });
    let first = tidyName(cell("first_name"));
    let last = tidyName(cell("last_name"));
    const full = tidyName(cell("full_name"));
    if (full && (!first || !last)) {
      // "Toe, Grace" or "Grace Toe".
      const comma = full.split(/\s*,\s*/);
      const words = full.split(" ");
      if (comma.length === 2) [last = "", first = ""] = comma;
      else [first, last] = [words.slice(0, -1).join(" "), words.at(-1) ?? ""];
    }
    if (!first && !last) {
      note("there is no name.", true);
      continue;
    }
    if (!first || !last) {
      note("the first or the last name is missing.", true);
      continue;
    }
    if (first.length > 60 || last.length > 60) {
      note("the name is too long.", true);
      continue;
    }
    const phone = cell("phone") ? firstPhone(cell("phone")) : null;
    if (cell("phone") && !phone) note("the phone number could not be read and stays empty.");
    const gender = GENDER[cell("gender").toLowerCase()] ?? null;
    if (cell("gender") && !gender) note("the gender could not be read and stays empty.");
    const dates = (["birth_date", "joined_on"] as const).map((field) => {
      const value = cell(field);
      if (!value) return null;
      const label = field === "birth_date" ? "birthday" : "member since date";
      const date = parseDate(value, order, today);
      if (!date) note(`the ${label} could not be read and stays empty.`);
      else if (date > today || date <= "1900-01-01")
        note(`the ${label} cannot be right and stays empty.`);
      else return date;
      return null;
    });
    const key = [first, last, phone ?? ""].join("|").toLowerCase();
    const before = seen.get(key);
    if (before) {
      note(`is the same person as row ${before}.`, true);
      continue;
    }
    seen.set(key, line);
    people.push({
      line,
      first_name: first,
      last_name: last,
      phone,
      gender,
      birth_date: dates[0] ?? null,
      joined_on: dates[1] ?? null,
      address: cell("address").slice(0, 160) || null,
      departments: cell("departments")
        .split(/[,;/|]/)
        .map((d) => d.trim().slice(0, 60))
        .filter((d) => d && !/^(none|n\/?a|-+)$/i.test(d)),
    });
  }
  return { people, notes };
}
