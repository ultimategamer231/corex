// Reads the statement of a bank or mobile money: a list (CSV or Excel) with any columns, or one of the three
// files banks make for computers (OFX, CAMT.053, MT940). What cannot be read is left out and said, never
// guessed. Server only; a file is text here, and nothing in it is run.
import { createHash } from "node:crypto";
import { parseCsv } from "@corex/core/csv";
import { MoneyError } from "@corex/core/money";
import { currencyInfo, type NumberStyle, parseAmount } from "@corex/core/money-any";
import { decodeXml, excelDate, readXlsx, type SheetRow } from "@corex/core/xlsx-read";
import { words } from "@/words";
import { numberStyle } from "../show";
import { FileProblem, plain, textOf } from "../starting-files";
import type { ColumnRole, Columns, FileTable, ReadFile, Statement, StatementLine } from "./columns";

const E = words.bank.errors;
const MAX_LINES = 5000;
export type ReadContext = { currency: string; country: string };

const tidy = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** A calendar day, or null when there is none like it. */
function day(y: number, m: number, d: number): string | null {
  const at = new Date(Date.UTC(y < 100 ? 2000 + y : y, m - 1, d));
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
}
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** "31/12/2026", "2026-12-31 14:05", "31-Dec-26", "Dec 31, 2026", "20261231" or a day of Excel. */
export function dayFrom(text: string, order: Columns["order"], excel: boolean): string | null {
  const value = text.trim();
  if (excel && /^\d{1,5}(\.\d+)?$/.test(value)) return excelDate(value);
  const iso = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?!\d)/.exec(value);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const digits = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})(?!\d)/.exec(value);
  if (digits) {
    const [a, b, y] = [Number(digits[1]), Number(digits[2]), Number(digits[3])];
    return order === "mdy" ? day(y, a, b) : day(y, b, a);
  }
  const named =
    /^(\d{1,2})[ \-/]?([a-z]{3})[a-z]*\.?[ \-/,]*(\d{4}|\d{2})(?!\d)/i.exec(value) ??
    /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})(?!\d)/i.exec(value);
  if (!named) return null;
  const [d, m] = /^\d/.test(named[1] ?? "") ? [named[1], named[2]] : [named[2], named[1]];
  const month = MONTHS.indexOf((m ?? "").toLowerCase()) + 1;
  return month ? day(Number(named[3]), month, Number(d)) : null;
}

/** Banks often write figures their own way, whatever the country does: the file shows it. */
function styleOf(cells: string[], country: string): NumberStyle {
  const ends = (sign: string) =>
    cells.filter((c) => new RegExp(`\\${sign}\\d{1,2}(\\D|$)`).test(c)).length;
  const [point, comma] = [ends("."), ends(",")];
  if (point > comma) return { thousands: ",", decimal: "." };
  if (comma > point) return { thousands: ".", decimal: "," };
  return numberStyle(country);
}

type Read = { minor: number; side: "in" | "out" | null };
/** An amount with its sign: "-1,250.50", "(1,250.50)", "1,250.50 DR", "US$ 1,250.50". Null: not an amount. */
export function signedAmount(
  text: string,
  currency: string,
  style: NumberStyle,
  excel: boolean,
): Read | null {
  let value = text.trim();
  if (value === "" || /^[-–.]*$/.test(value)) return { minor: 0, side: null };
  const said = /(?:^|[\s\d)])(cr|dr|c|d)\.?$/i.exec(value)?.[1]?.toLowerCase();
  if (said) value = value.replace(/(cr|dr|c|d)\.?$/i, "").trim();
  const less = /^\(.*\)$/.test(value) || /^[^\d]*[-–−]/.test(value) || /[-–−]$/.test(value);
  value = value
    .replace(/[()–−+-]/g, "")
    .replace(/^\D*[^\d.,]|\D+$/g, "")
    .trim();
  const { decimals } = currencyInfo(currency);
  let minor: number;
  if (excel && /^\d*(\.\d+)?$/.test(value)) {
    // Excel keeps 0.1 + 0.2 as 0.30000000000000004.
    const exact = Number(value) * 10 ** decimals;
    minor = Math.round(exact);
    if (Math.abs(exact - minor) > 0.001) return null;
  } else if (/^0+([.,]0*)?$/.test(value)) minor = 0;
  else {
    try {
      minor = Number(parseAmount(value, currency, style));
    } catch (error) {
      if (error instanceof MoneyError) return null;
      throw error;
    }
  }
  if (!Number.isSafeInteger(minor)) return null;
  const side = said ? (said.startsWith("d") ? "out" : "in") : less ? "out" : null;
  return { minor, side };
}

// Lists -------------------------------------------------------------------------------------------------

const GUESS: [ColumnRole, RegExp][] = [
  ["balance", /balance/],
  ["fee", /^(transaction )?(fees?|charges?|commission|tariff)\b/],
  [
    "number",
    /^((financial )?(transaction|trans|txn|trx|tran) (id|no|number)|receipt (no|number)|id)$/,
  ],
  ["side", /^(dr cr|cr dr|debit credit|d c|direction|sign)$/],
  ["in", /^(credits?|cr|deposits?|(money|paid) in|in|received|lodgements?)\b/],
  ["out", /^(debits?|dr|withdrawals?|(money|paid) out|out|payments?$)/],
  ["amount", /amount|^amt|^value$/],
  ["reference", /ref|cheque|check no|voucher|slip/],
  ["day", /date|^day$|^time$/],
  [
    "text",
    /descr|detail|narrat|particular|remark|memo|payee|beneficiary|name|message|purpose|information|^(from|to|type|text)$|transaction type/,
  ],
];
const ONCE: ColumnRole[] = [
  "day",
  "amount",
  "in",
  "out",
  "side",
  "fee",
  "balance",
  "reference",
  "number",
];

function guess(heads: string[]): ColumnRole[] {
  const plainHeads = heads.map(plain);
  const roles = plainHeads.map((head): ColumnRole =>
    head === "" ? "none" : (GUESS.find(([, words]) => words.test(head))?.[0] ?? "none"),
  );
  // The day the money moved, not the day it counts for interest.
  const days = roles.flatMap((r, i) => (r === "day" ? [i] : []));
  const best = days.find((i) => !/value/.test(plainHeads[i] ?? "")) ?? days[0];
  for (const i of days) if (i !== best) roles[i] = "none";
  const seen = new Set<ColumnRole>();
  return roles.map((role, i) => {
    if (i !== best && ONCE.includes(role) && seen.has(role)) return "none";
    seen.add(role);
    // "Amount" beside money in and money out is one of them again.
    return role === "amount" && roles.includes("in") && roles.includes("out") ? "none" : role;
  });
}
const SIDES = /^(cr|dr|c|d|\+|-|credit|debit|in|out)$/i;

/** "Credit" and "Debit" in a column with any name say where the money went. */
function withSide(roles: ColumnRole[], cells: (i: number) => string[]): ColumnRole[] {
  const says = (i: number) => cells(i).length > 0 && cells(i).every((v) => SIDES.test(v.trim()));
  if (!roles.includes("amount")) return roles;
  const at = roles.findIndex((r, i) => (r === "side" || r === "text" || r === "none") && says(i));
  return roles.map((r, i) => (i === at ? "side" : r === "side" ? "text" : r));
}
const enough = (roles: readonly ColumnRole[]) =>
  roles.includes("day") &&
  (roles.includes("amount") || roles.includes("in") || roles.includes("out"));

/** Which is first, when the days themselves say it: 25/12/2026 can only be one of the two. */
function orderOf(cells: string[], country: string): Columns["order"] {
  for (const cell of cells) {
    const found = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ]\d{2}/.exec(cell.trim());
    if (found && Number(found[1]) > 12) return "dmy";
    if (found && Number(found[2]) > 12) return "mdy";
  }
  return country === "US" ? "mdy" : "dmy";
}

function readList(
  rows: SheetRow[],
  excel: boolean,
  c: ReadContext,
  chosen: { header: string; columns: Columns } | null,
): ReadFile {
  // Name, number and period of the account often stand above the names of the columns.
  const start = rows.slice(0, 40).findIndex((r) => enough(guess(r.cells)));
  const at = start === -1 ? rows.findIndex((r) => r.cells.filter(Boolean).length > 2) : start;
  const head = rows[at];
  if (!head) throw new FileProblem(E.noLines);
  const body = rows.slice(at + 1);
  if (body.length > MAX_LINES) throw new FileProblem(E.tooMany);
  const width = Math.min(
    60,
    Math.max(head.cells.length, ...body.slice(0, 50).map((r) => r.cells.length)),
  );
  const heads = Array.from({ length: width }, (_, i) => tidy(head.cells[i] ?? "", 60));
  const header = heads.map(plain).join("|");
  const of = (role: ColumnRole, roles: readonly ColumnRole[]) => roles.indexOf(role);
  const columnCells = (i: number) =>
    i < 0 ? [] : body.map((r) => r.cells[i] ?? "").filter(Boolean);
  const own =
    chosen?.header === header && chosen.columns.roles.length === width ? chosen.columns : null;
  const roles = own?.roles ?? withSide(guess(heads), columnCells);
  const state = heads.findIndex((h) => plain(h) === "status");
  const columns: Columns = own ?? {
    roles,
    order: orderOf(columnCells(of("day", roles)), c.country),
  };
  const table: FileTable = {
    heads: heads.map((h, i) => h || words.bank.column(i + 1)),
    first: heads.map((_, i) => tidy(columnCells(i)[0] ?? "", 60)),
    columns,
    header,
  };
  // A list read with other columns has other texts, so it counts as another kind of file.
  const texts = roles.flatMap((r, i) =>
    ["text", "reference", "number", "fee"].includes(r) ? [`${r}${i}`] : [],
  );
  const statement: Statement = {
    source: `file:list:${hash([header, ...texts].join("|"))}`,
    from: null,
    to: null,
    opening: null,
    closing: null,
    lines: [],
    leftOut: [],
  };
  if (!enough(roles)) return { statement, table, problem: E.columns };

  const cell = (row: SheetRow, role: ColumnRole) => row.cells[of(role, roles)] ?? "";
  const amounts = (["amount", "in", "out", "fee", "balance"] as const).flatMap((r) =>
    columnCells(of(r, roles)),
  );
  const style = styleOf(amounts, c.country);
  const read = (text: string) => signedAmount(text, c.currency, style, excel);
  type Line = StatementLine & { fee: number; sure: boolean; balance: number | null };
  const found: Line[] = [];
  let before: number | null = null;
  for (const row of body) {
    const on = dayFrom(cell(row, "day"), columns.order, excel);
    if (/fail|reject|declin|cancel|pending/i.test(row.cells[state] ?? "")) {
      statement.leftOut.push({ line: row.line, why: E.notDone });
      continue;
    }
    const text = tidy(
      roles
        .flatMap((r, i) => (r === "text" ? [row.cells[i] ?? ""] : []))
        .filter(Boolean)
        .join(" "),
      500,
    );
    const balance = cell(row, "balance") ? read(cell(row, "balance")) : null;
    const signed = balance && (balance.side === "out" ? -balance.minor : balance.minor);
    const [amount, plus, minus, fee] = [
      read(cell(row, "amount")),
      read(cell(row, "in")),
      read(cell(row, "out")),
      read(cell(row, "fee")),
    ];
    if (!amount || !plus || !minus || !fee) {
      // Page breaks and totals have no day; a line with a day must be read.
      if (on) statement.leftOut.push({ line: row.line, why: E.amount });
      continue;
    }
    const sum = amount.minor + plus.minor + minus.minor;
    if (sum === 0) {
      if (
        signed !== null &&
        found.length === 0 &&
        /open|start|forward|b f|previous/.test(plain(row.cells.join(" ")))
      )
        before = signed;
      continue;
    }
    if (!on) {
      if (cell(row, "day") && !/total|balance|page/i.test(cell(row, "day")))
        statement.leftOut.push({ line: row.line, why: E.day });
      continue;
    }
    const side = cell(row, "side").trim().toLowerCase();
    const out = side ? /^(d|-|out|paid|sent|withdraw)/.test(side) : amount.side === "out";
    const value =
      (out ? -amount.minor : amount.minor) +
      (plus.side === "out" ? -plus.minor : plus.minor) -
      minus.minor;
    if (value === 0) continue;
    found.push({
      day: on,
      amount: value,
      text,
      reference: tidy(cell(row, "reference") || cell(row, "number"), 120) || null,
      ref: tidy(cell(row, "number"), 200) || null,
      fee: fee.minor,
      sure: side !== "" || amount.minor === 0 || amount.side !== null,
      balance: signed,
    });
  }
  if (found.length === 0) return { statement, table, problem: E.noLines };

  // The newest first? Then the other way round, so that the balances follow each other.
  const [first, last] = [found[0] as Line, found.at(-1) as Line];
  const follows = (list: Line[]) =>
    list.slice(1).filter((l, i) => {
      const prior = list[i]?.balance;
      return (
        l.balance !== null &&
        prior != null &&
        Math.abs(l.balance - prior) === Math.abs(l.amount) + l.fee
      );
    }).length;
  const turned = [...found].reverse();
  const list =
    first.day > last.day || (first.day === last.day && follows(turned) > follows(found))
      ? turned
      : found;

  // Mobile money often writes every amount without a sign. The balance says where it went.
  let notice: string | null = null;
  const unsigned = list.every((l) => l.amount > 0) && list.some((l) => !l.sure);
  if (unsigned && list.every((l) => l.balance === null)) notice = words.bank.allIn;
  else if (unsigned) {
    let unsure = 0;
    list.forEach((l, i) => {
      const prior = i === 0 ? before : (list[i - 1]?.balance ?? null);
      if (l.balance !== null && prior !== null && l.balance === prior - l.amount - l.fee)
        l.amount = -l.amount;
      else if (l.balance === null || prior === null || l.balance !== prior + l.amount - l.fee)
        unsure += 1;
    });
    // Of the first line nobody knows what was before it.
    const [one] = list;
    if (
      unsure === 1 &&
      before === null &&
      one?.balance != null &&
      /^(sent|paid|to |payment|withdraw|cash out|debit)/i.test(one.text)
    )
      one.amount = -one.amount;
    else if (unsure > 1 && list.length > 1) return { statement, table, problem: E.noSign };
  }
  for (const { fee, sure: _sure, balance: _balance, ...l } of list) {
    statement.lines.push(l);
    if (fee > 0)
      statement.lines.push({
        ...l,
        amount: -fee,
        text: tidy(`${words.bank.feeOf} ${l.text}`, 500),
        ref: l.ref && `${l.ref} fee`,
      });
  }
  const [oldest, newest] = [list[0] as Line, list.at(-1) as Line];
  if (oldest.balance !== null && newest.balance !== null) {
    statement.opening = before ?? oldest.balance - oldest.amount + oldest.fee;
    statement.closing = newest.balance;
  }
  return { statement, table, problem: null, notice };
}

// Files made for computers -------------------------------------------------------------------------------------

const POINT: NumberStyle = { thousands: ",", decimal: "." };
const COMMA: NumberStyle = { thousands: ".", decimal: "," };

function exact(text: string, currency: string): number {
  const read = signedAmount(text, currency, text.includes(",") ? COMMA : POINT, false);
  if (!read) throw new FileProblem(E.unreadable);
  return read.side === "out" ? -read.minor : read.minor;
}
function sameCurrency(found: string | undefined, c: ReadContext) {
  if (found && found !== c.currency) throw new FileProblem(E.currency(found, c.currency));
}
const made = (source: string, part: Partial<Statement>): ReadFile => {
  const statement = {
    source,
    from: null,
    to: null,
    opening: null,
    closing: null,
    lines: [],
    leftOut: [],
    ...part,
  };
  if (statement.lines.length > MAX_LINES) throw new FileProblem(E.tooMany);
  return { statement, table: null, problem: statement.lines.length === 0 ? E.noLines : null };
};

/** OFX and its older brother QFX: tags, in the old form without an end. */
function readOfx(text: string, c: ReadContext): ReadFile {
  const tag = (part: string, name: string) =>
    tidy(decodeXml(new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(part)?.[1] ?? ""), 500);
  const on = (value: string) => dayFrom(value.slice(0, 8), "dmy", false);
  sameCurrency(tag(text, "CURDEF").toUpperCase() || undefined, c);
  const lines: StatementLine[] = [];
  for (const part of text.split(/<STMTTRN>/i).slice(1)) {
    const own = part.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] ?? "";
    const [date, value] = [on(tag(own, "DTPOSTED")), tag(own, "TRNAMT")];
    if (!date || !value) throw new FileProblem(E.unreadable);
    const amount = exact(value, c.currency);
    if (amount === 0) continue;
    lines.push({
      day: date,
      amount,
      text: tidy([...new Set([tag(own, "NAME"), tag(own, "MEMO")])].filter(Boolean).join(" "), 500),
      reference: tidy(tag(own, "CHECKNUM") || tag(own, "REFNUM"), 120) || null,
      ref: tidy(tag(own, "FITID"), 200) || null,
    });
  }
  const ledger = /<LEDGERBAL>[\s\S]*?(?=<\/LEDGERBAL>|<AVAILBAL>|$)/i.exec(text)?.[0] ?? "";
  const asOf = on(tag(ledger, "DTASOF"));
  const end = on(tag(text, "DTEND"));
  const newest = lines.reduce((max, l) => (l.day > max ? l.day : max), "");
  // The balance can be from a later day than the last line.
  const closing =
    tag(ledger, "BALAMT") && asOf && asOf >= newest && (!end || asOf <= end)
      ? exact(tag(ledger, "BALAMT"), c.currency)
      : null;
  return made("file:ofx", {
    from: on(tag(text, "DTSTART")),
    lines,
    closing,
    opening: closing === null ? null : closing - lines.reduce((sum, l) => sum + l.amount, 0),
  });
}

/** CAMT.053, the file of banks in Europe and of international ones. */
function readCamt(raw: string, c: ReadContext): ReadFile {
  if (/<!(DOCTYPE|ENTITY)/i.test(raw)) throw new FileProblem(E.unreadable);
  const text = raw.replace(/<(\/?)[\w.-]+:/g, "<$1");
  const all = (part: string, name: string) =>
    [...part.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "g"))].map(
      (m) => m[1] ?? "",
    );
  const one = (part: string, name: string) => all(part, name)[0] ?? "";
  const leaf = (part: string, name: string) => tidy(decodeXml(one(part, name)), 500);
  const amount = (part: string) => {
    const found = /<Amt(?:\s[^>]*?Ccy="([A-Z]{3})")?[^>]*>([^<]*)</.exec(part);
    sameCurrency(found?.[1], c);
    const minor = Math.abs(exact(found?.[2] ?? "", c.currency));
    return leaf(part, "CdtDbtInd") === "DBIT" ? -minor : minor;
  };
  const on = (part: string) => dayFrom(leaf(part, "Dt") || leaf(part, "DtTm"), "dmy", false);
  const lines: StatementLine[] = [];
  const leftOut: Statement["leftOut"] = [];
  let opening: number | null = null;
  let closing: number | null = null;
  const statements = all(text, "Stmt");
  if (new Set(statements.map((s) => leaf(one(s, "Acct"), "Id"))).size > 1)
    throw new FileProblem(E.twoAccounts);
  for (const statement of statements) {
    for (const balance of all(statement, "Bal")) {
      const code = leaf(one(balance, "Tp"), "Cd");
      if ((code === "OPBD" || code === "PRCD") && opening === null) opening = amount(balance);
      if (code === "CLBD") closing = amount(balance);
    }
    for (const entry of all(statement, "Ntry")) {
      // Announced only: it comes again when it is booked.
      const state = leaf(entry, "Sts");
      if (state && !/BOOK/.test(state)) continue;
      const booked = on(one(entry, "BookgDt")) ?? on(one(entry, "ValDt"));
      if (!booked) throw new FileProblem(E.unreadable);
      const minor = amount(entry.replace(/<NtryDtls>[\s\S]*<\/NtryDtls>/, ""));
      if (minor === 0) continue;
      const other = minor > 0 ? one(entry, "Dbtr") : one(entry, "Cdtr");
      const end = leaf(entry, "EndToEndId");
      lines.push({
        day: booked,
        amount: minor,
        text: tidy(
          [
            ...new Set([
              leaf(other, "Nm"),
              ...all(entry, "Ustrd").map((u) => tidy(decodeXml(u), 300)),
              leaf(entry, "AddtlNtryInf"),
            ]),
          ]
            .filter(Boolean)
            .join(" "),
          500,
        ),
        reference: end && end !== "NOTPROVIDED" ? tidy(end, 120) : null,
        ref: tidy(leaf(entry, "AcctSvcrRef"), 200) || null,
      });
    }
  }
  return made("file:camt053", { lines, leftOut, opening, closing });
}

/** MT940, the older one of banks everywhere: a field starts with its number between two points. */
function readMt940(text: string, c: ReadContext): ReadFile {
  const fields = [
    ...`\n${text}`.matchAll(/\n:(\d{2}[A-Z]?):([\s\S]*?)(?=\r?\n:\d{2}[A-Z]?:|\r?\n-|$)/g),
  ].map((m) => [m[1] ?? "", (m[2] ?? "").trim()] as const);
  const lines: StatementLine[] = [];
  let opening: number | null = null;
  let closing: number | null = null;
  const accounts = new Set<string>();
  const balance = (value: string) => {
    const found = /^([CD])\d{6}([A-Z]{3})([\d,]+)/.exec(value);
    if (!found) throw new FileProblem(E.unreadable);
    sameCurrency(found[2], c);
    const minor = exact(found[3] ?? "", c.currency);
    return found[1] === "D" ? -minor : minor;
  };
  for (const [name, value] of fields) {
    if (name === "25") accounts.add(value);
    else if (/^60[FM]$/.test(name)) opening ??= balance(value);
    else if (/^62[FM]$/.test(name)) closing = balance(value);
    else if (name === "61") {
      const found =
        /^(\d{6})(\d{4})?(R?[CD])[A-Z]?([\d,]+)([A-Z][A-Z0-9]{3})?([^\r\n]*)([\s\S]*)$/.exec(value);
      const valued =
        found &&
        day(
          Number(found[1]?.slice(0, 2)),
          Number(found[1]?.slice(2, 4)),
          Number(found[1]?.slice(4)),
        );
      if (!found || !valued) throw new FileProblem(E.unreadable);
      // The day it was booked has no year: the one nearest to the other day.
      const [m, d] = [Number(found[2]?.slice(0, 2)), Number(found[2]?.slice(2))];
      const near = [-1, 0, 1].flatMap((n) => day(Number(valued.slice(0, 4)) + n, m, d) ?? []);
      const booked = found[2]
        ? near.sort(
            (a, b) =>
              Math.abs(Date.parse(a) - Date.parse(valued)) -
              Math.abs(Date.parse(b) - Date.parse(valued)),
          )[0]
        : valued;
      const minor = exact(found[4] ?? "", c.currency);
      if (minor === 0) continue;
      const [own = "", bank = ""] = (found[6] ?? "").split("//");
      lines.push({
        day: booked ?? valued,
        // RC takes a credit back, RD a debit.
        amount: found[3] === "D" || found[3] === "RC" ? -minor : minor,
        text: tidy(found[7] ?? "", 500),
        reference: own && own !== "NONREF" ? tidy(own, 120) : null,
        ref: tidy(bank, 200) || null,
      });
    } else if (name === "86") {
      const last = lines.at(-1);
      // "?20Rent ?21December": the parts of the text in the way of German banks.
      if (last)
        last.text = tidy(
          `${last.text} ${value.replace(/\r?\n/g, "").replace(/\?\d{2}/g, " ")}`,
          500,
        );
    }
  }
  if (accounts.size > 1) throw new FileProblem(E.twoAccounts);
  return made("file:mt940", { lines, opening, closing });
}

/** Any file of a bank. `chosen`: what somebody said its columns are. */
export function readStatement(
  name: string,
  data: Buffer,
  c: ReadContext,
  chosen: { header: string; columns: Columns } | null = null,
): ReadFile {
  if (data.length > 4 && data.readUInt32LE(0) === 0x04034b50)
    return readList(readXlsx(data), true, c, chosen);
  if (/\.pdf$/i.test(name) || data.subarray(0, 5).toString("latin1") === "%PDF-")
    throw new FileProblem(E.pdf);
  if (/\.xls$/i.test(name)) throw new FileProblem(E.oldExcel);
  // A picture or a program with the name of a list.
  if (data.includes(0)) throw new FileProblem(E.file);
  const text = textOf(data).replace(/^\uFEFF/, "");
  if (/<OFX>/i.test(text)) return readOfx(text, c);
  if (/<(\w+:)?BkToCstmrStmt/.test(text)) return readCamt(text, c);
  if (/(^|\n):20:/.test(text) && /\n:60[FM]:/.test(text)) return readMt940(text, c);
  if (/^\s*</.test(text)) throw new FileProblem(E.file);
  let rows: SheetRow[];
  try {
    // One line stands before it, see tabs().
    rows = parseCsv(tabs(text)).map((r) => ({ ...r, line: r.line - 1 }));
  } catch {
    throw new FileProblem(E.unreadable);
  }
  return readList(rows, false, c, chosen);
}

/** A list with tabs between its columns, as some banks call Excel. Its first line can be the name of the bank. */
function tabs(text: string): string {
  const start = text.split(/\r?\n/, 40);
  const most = (sign: string) => Math.max(...start.map((l) => l.split(sign).length));
  const [tab, semicolon, comma] = [most("\t"), most(";"), most(",")];
  if (tab > semicolon && tab > comma)
    return `,,\n${text}`
      .split(/\r?\n/)
      .map((l) =>
        l
          .split("\t")
          .map((v) => `"${v.replace(/^"|"$/g, "").replaceAll('"', '""')}"`)
          .join(","),
      )
      .join("\n");
  // The separator is read from the first line, so that line gets the one the list has.
  return `${semicolon > comma ? ";;" : ",,"}\n${text}`;
}
