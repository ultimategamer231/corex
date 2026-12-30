// Reads the two files of the starting balances, as other programs and accountants write them:
// any order of columns, a heading above them, totals below. What cannot be read is left out
// and said, never guessed. Server only. A file is text here: no formula is run (FIN-29).
import { parseCsv } from "@corex/core/csv";
import { currencyInfo, isAnyCurrency } from "@corex/core/money-any";
import { excelDate, readXlsx, type SheetRow } from "@corex/core/xlsx-read";
import { words } from "@/words";
import { forInput, minorOf } from "./amounts";
import type { LineRow, OpenRow, Owed } from "./starting";

const E = words.starting.errors;
const MAX_ROWS = 2000;
export const MAX_FILE_BYTES = 3_000_000;

export class FileProblem extends Error {}
export type LeftOut = { line: number; why: string };
export type ReadAccount = {
  id: string;
  code: string;
  name: string;
  key: string | null;
  currency: string | null;
};
type Context = { main: string; country: string };

/** Excel on Windows still saves CSV files in the old Windows letters. */
export function textOf(data: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

export const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

type Column = "code" | "account" | "currency" | "debit" | "credit" | "worth";
type OpenColumn = "name" | "number" | "date" | "due" | "currency" | "amount";
const BALANCE_COLUMNS: [Column, RegExp][] = [
  ["code", /^(account )?(code|number|no|nr)$|^gl (code|account)$/],
  ["worth", /worth|value|base|equivalent/],
  ["currency", /^currency|^cur$/],
  ["debit", /^(closing |ending )?(debits?|dr)\b/],
  ["credit", /^(closing |ending )?(credits?|cr)\b/],
  ["account", /account|name|description/],
];
const OPEN_COLUMNS: [OpenColumn, RegExp][] = [
  ["due", /^due|due date|pay by/],
  ["date", /date|^day$|issued/],
  ["number", /number|(invoice|bill) (no|nr)|^(no|nr|num|ref|reference|invoice|bill)$/],
  ["currency", /^currency|^cur$/],
  ["amount", /open|balance|amount|unpaid|outstanding|total/],
  ["name", /customer|client|supplier|vendor|name|contact/],
];

type Table<C extends string> = {
  rows: SheetRow[];
  cell: (row: SheetRow, column: C) => string;
  excel: boolean;
};

function tableOf<C extends string>(
  name: string,
  data: Buffer,
  columns: [C, RegExp][],
  needed: C[],
  missing: string,
): Table<C> {
  const excel = data.length > 4 && data.readUInt32LE(0) === 0x04034b50;
  let rows: SheetRow[];
  if (excel) rows = readXlsx(data);
  else {
    // A picture or a program with the name of a list.
    if (!/\.(csv|txt)$/i.test(name) || data.includes(0)) throw new FileProblem(E.file);
    try {
      rows = parseCsv(textOf(data));
    } catch {
      throw new FileProblem(E.unreadable);
    }
  }
  // Name, address and period often stand above the names of the columns.
  for (const [at, row] of rows.slice(0, 20).entries()) {
    const found = new Map<C, number>();
    row.cells.forEach((cell, i) => {
      const column = columns.find(([c, words]) => !found.has(c) && words.test(plain(cell)))?.[0];
      if (column) found.set(column, i);
    });
    if (!needed.every((c) => found.has(c))) continue;
    const rest = rows.slice(at + 1);
    if (rest.length > MAX_ROWS) throw new FileProblem(E.rows);
    return {
      rows: rest,
      excel,
      cell: (r, column) => {
        const i = found.get(column);
        return i === undefined ? "" : (r.cells[i] ?? "").trim().slice(0, 200);
      },
    };
  }
  throw new FileProblem(missing);
}

const isTotal = (text: string) => /^(grand |sub ?)?totals?\b/.test(plain(text));
const isZero = (text: string) => !/[1-9]/.test(text);

/** An amount of the file as the form shows it; null when it cannot be one. */
function amountOf(text: string, currency: string, country: string, excel: boolean): string | null {
  const { decimals } = currencyInfo(currency);
  const bare = text.replace(new RegExp(`^${currency}\\s*|\\s*${currency}$`, "i"), "");
  // Excel keeps numbers with a point, and 0.1 + 0.2 as 0.30000000000000004.
  if (excel && /^\d+(\.\d+)?$/.test(bare)) {
    const minor = Number(bare) * 10 ** decimals;
    const whole = Math.round(minor);
    if (Math.abs(minor - whole) > 0.001 || !Number.isSafeInteger(whole)) return null;
    return forInput(whole, currency, country);
  }
  const minor = minorOf(bare, currency, country);
  return minor === null ? null : forInput(minor, currency, country);
}

/** 2026-03-31, 31/03/2026, 31.3.26, 31 Mar 2026 or a day of Excel. */
export function dayOf(text: string, country: string, excel: boolean): string | null {
  if (excel && /^\d+(\.\d+)?$/.test(text)) return excelDate(text);
  const make = (y: number, m: number, d: number) => {
    const day = new Date(Date.UTC(y < 100 ? 2000 + y : y, m - 1, d));
    return day.getUTCMonth() === m - 1 && day.getUTCDate() === d
      ? day.toISOString().slice(0, 10)
      : null;
  };
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return make(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const digits = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/.exec(text);
  if (digits) {
    const [a, b, y] = [Number(digits[1]), Number(digits[2]), Number(digits[3])];
    return country === "US" ? make(y, a, b) : make(y, b, a);
  }
  const named = /^(\d{1,2})[ \-]([a-z]{3})[a-z]*\.?[ \-,]+(\d{4})$/i.exec(text);
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const month = months.indexOf((named?.[2] ?? "").toLowerCase()) + 1;
  return named && month ? make(Number(named[3]), month, Number(named[1])) : null;
}

export function readBalances(name: string, data: Buffer, accounts: ReadAccount[], c: Context) {
  const table = tableOf(name, data, BALANCE_COLUMNS, ["debit", "credit"], E.columnsBalances);
  const byCode = new Map(accounts.map((a) => [plain(a.code), a]));
  const byName = new Map(accounts.map((a) => [plain(a.name), a]));
  const lines: LineRow[] = [];
  const leftOut: LeftOut[] = [];
  for (const row of table.rows) {
    const [code, label] = [table.cell(row, "code"), table.cell(row, "account")];
    const [debit, credit] = [table.cell(row, "debit"), table.cell(row, "credit")];
    if (isTotal(label) || isTotal(code) || (isZero(debit) && isZero(credit))) continue;
    // "1000 Cash", "1000 - Cash" and "Cash (1000)" in one column.
    const both = /^([\d-]+)[ .:·-]+(.+)$/.exec(label);
    const account =
      byCode.get(plain(code)) ??
      byName.get(plain(label)) ??
      (both && (byName.get(plain(both[2] ?? "")) ?? byCode.get(plain(both[1] ?? "")))) ??
      byCode.get(plain(label));
    if (account?.key === "customers" || account?.key === "suppliers") {
      leftOut.push({ line: row.line, why: E[account.key] });
      continue;
    }
    const said = table.cell(row, "currency").toUpperCase();
    const currency = said || account?.currency || c.main;
    if (!isAnyCurrency(currency)) {
      leftOut.push({ line: row.line, why: E.currency });
      continue;
    }
    const read = (text: string, code: string) =>
      isZero(text) ? "" : amountOf(text, code, c.country, table.excel);
    const amounts = [read(debit, currency), read(credit, currency)];
    if (amounts.includes(null)) {
      leftOut.push({ line: row.line, why: E.readAmount });
      continue;
    }
    lines.push({
      key: `file-${row.line}`,
      account: account?.id ?? "",
      currency,
      debit: amounts[0] ?? "",
      credit: amounts[1] ?? "",
      worth: currency === c.main ? "" : (read(table.cell(row, "worth"), c.main) ?? ""),
      ...(account ? {} : { unknown: [code, label].filter(Boolean).join(" ") || "?" }),
    });
  }
  return { rows: lines, leftOut };
}

/** The invoices customers did not pay yet, or the bills the business did not pay. */
export function readOpen(what: Owed, name: string, data: Buffer, c: Context) {
  const needed: OpenColumn[] = ["name", "number", "date", "amount"];
  const missing = what === "open" ? E.columnsOpen : E.columnsBills;
  const table = tableOf(name, data, OPEN_COLUMNS, needed, missing);
  const open: OpenRow[] = [];
  const leftOut: LeftOut[] = [];
  for (const row of table.rows) {
    const who = table.cell(row, "name");
    const amount = table.cell(row, "amount");
    if (isTotal(who) || isZero(amount)) continue;
    const currency = table.cell(row, "currency").toUpperCase() || c.main;
    const day = dayOf(table.cell(row, "date"), c.country, table.excel);
    const typedDue = table.cell(row, "due");
    const due = typedDue ? dayOf(typedDue, c.country, table.excel) : "";
    const known = isAnyCurrency(currency);
    const value = known ? amountOf(amount, currency, c.country, table.excel) : null;
    const why = !known
      ? E.currency
      : value === null
        ? E.readAmount
        : day === null || due === null
          ? E.readDate
          : null;
    if (why !== null) {
      leftOut.push({ line: row.line, why });
      continue;
    }
    open.push({
      key: `${what}-file-${row.line}`,
      name: who.slice(0, 120),
      number: table.cell(row, "number").slice(0, 40),
      date: day ?? "",
      due: due ?? "",
      currency,
      amount: value ?? "",
    });
  }
  return { rows: open, leftOut };
}
