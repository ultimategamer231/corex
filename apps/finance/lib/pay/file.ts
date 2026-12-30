// The file or list a client uploads at their bank or mobile money company (FIN-50). Numbers of accounts are text,
// so no zero in front is lost.
import { buildXlsx, XLSX_TYPE } from "@corex/core/xlsx";
import { currencyInfo } from "@corex/core/money-any";
import { words } from "@/words";
import type { PayColumn, PayFormat } from "./format";

const W = words.paying;

/** One transfer, as payment_file and send_payment_run give it. */
export type Transfer = {
  item_id: string;
  line_no: number;
  name: string;
  kind: string;
  company: string | null;
  branch: string | null;
  holder: string | null;
  number: string | null;
  amount_minor: number;
  currency: string;
  reference: string;
};

/** 125050 cents as "1250.50": the way banks read it in every country. */
function major(minor: number, currency: string): string {
  const { decimals } = currencyInfo(currency);
  const digits = String(minor).padStart(decimals + 1, "0");
  return decimals === 0 ? digits : `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

export function payFile(
  transfers: readonly Transfer[],
  { kind, separator, with_titles, columns }: PayFormat,
  { name, day }: { name: string; day: string },
): { body: string | Buffer; type: string; extension: string } {
  const value = (t: Transfer, c: PayColumn, i: number): string => {
    switch (c.field) {
      case "amount":
        return major(t.amount_minor, t.currency);
      case "day":
        return day;
      case "line":
        return String(i + 1);
      case "text":
        return c.text;
      case "holder":
        return t.holder ?? t.name;
      default:
        return t[c.field] ?? "";
    }
  };
  const titles = columns.map((c) => c.title || W.setup.fields[c.field]);
  if (kind === "xlsx")
    return {
      body: buildXlsx({
        name,
        columns: titles,
        rows: transfers.map((t, i) =>
          columns.map((c) => {
            const text = value(t, c, i);
            return c.field === "amount" || c.field === "line" ? Number(text) : text;
          }),
        ),
      }),
      type: XLSX_TYPE,
      extension: "xlsx",
    };
  const between = separator === "tab" ? "\t" : separator;
  const cell = (text: string) => {
    const line = text.replace(/[\r\n\t]+/g, " ");
    // A phone number may begin with a plus; nothing else that a spreadsheet would work out may.
    const safe = /^[=@]|^[+-](?![\d\s]+$)/.test(line) ? `'${line}` : line;
    return safe.includes(between) || safe.includes('"') ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = transfers.map((t, i) => columns.map((c) => cell(value(t, c, i))));
  if (with_titles) lines.unshift(titles.map(cell));
  return {
    body: lines.map((l) => `${l.join(between)}\r\n`).join(""),
    type: "text/csv; charset=utf-8",
    extension: "csv",
  };
}
