// What the pages of the matching read.
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { cache } from "react";
import { notFound } from "next/navigation";
import { isUuid } from "@corex/product/ids";
import { words } from "@/words";
import { type AccountRow, loadAccounts } from "../finance";
import { invoiceName } from "../invoice-name";
import { getSettings } from "../org";
import { MANAGER, READERS } from "../roles";
import { requireRoles } from "../session";
import type { Show } from "../show";
import type { FinanceDb } from "../supabase";

const W = words.bank;

/** The account of a page about statements, or of one about counting. `roles`: who may open it. */
export async function requireAccount(id: string, kind: "bank" | "cash", roles = MANAGER) {
  const { supabase } = await requireRoles(roles);
  if (!isUuid(id)) notFound();
  const account = (await loadAccounts(supabase)).find((a) => a.id === id);
  if (!account || (account.type === "cash") !== (kind === "cash")) notFound();
  return { supabase, account };
}

/** The calendar day of a moment where the business is. */
export async function localDay(at: string): Promise<string> {
  return todayIso((await getSettings()).timezone, new Date(at));
}

export type BankWork = {
  account_id: string;
  name: string;
  type: AccountRow["type"];
  open_lines: number;
  first_open: string | null;
  up_to: string | null;
  last_line: string | null;
  last_count: string | null;
  moves: boolean;
};
/** What waits on each account: lines to match, and cash boxes to count. */
export const loadBankWork = cache(async (): Promise<BankWork[]> => {
  const { supabase } = await requireRoles(READERS);
  return rows(await supabase.rpc("bank_work").order("name").order("account_id")) as BankWork[];
});

export type BankState = {
  first_day: string;
  bank: number;
  books: number;
  start_off: number;
  entries: number;
  open: number;
  open_count: number;
  left_out: number;
  later: number;
};
export async function loadState(db: FinanceDb, account: string, day: string) {
  return rows(
    await db.rpc("bank_state", { p_account_id: account, p_day: day }),
  ) as BankState | null;
}

export type OpenEntry = {
  entry_id: string;
  line_no: number;
  entry_date: string;
  amount: number;
  memo: string | null;
  contact: string | null;
  cancels: boolean;
  twice: boolean;
};
export const ENTRY =
  "entry_id, line_no, entry_no, entry_date, amount, memo, contact, cancels, twice";

/** What an entry is called in a list: the note somebody wrote, and who it was with. */
export const entryName = (e: Pick<OpenEntry, "memo" | "contact" | "cancels">) => {
  const name = [e.memo, e.contact].filter(Boolean).join(", ") || words.reports.what;
  return e.cancels ? words.reports.takenBack(name) : name;
};

export type Suggestion = {
  kind: "entry" | "rule" | "invoice" | "bill" | "different";
  sure: boolean;
  text: string;
  /** For the button that says yes at once. */
  fields: Record<string, string>;
};

/** The suggestions for the lines of a page, in words. */
export async function loadSuggestions(
  db: FinanceDb,
  account: string,
  lines: string[],
  show: Show,
  currency: string,
) {
  if (lines.length === 0) return new Map<string, Suggestion>();
  const found = rows(
    await db.rpc("bank_suggestions", { p_account_id: account }).in("line_id", lines),
  );
  const of = (kind: string, key: "entry_id" | "rule_id" | "document_id") =>
    found.flatMap((f) => (f.kind === kind && f[key] ? [f[key]] : []));
  const entryIds = [...of("entry", "entry_id"), ...of("different", "entry_id")];
  const [entries, rules, invoices, bills] = await Promise.all([
    entryIds.length
      ? db
          .rpc("bank_open_entries", { p_account_id: account })
          .select(ENTRY)
          .in("entry_id", entryIds)
          .then(rows)
      : [],
    db
      .from("bank_rules")
      .select("id, memo, category_id, contact_id, category:chart_accounts(name)")
      .in("id", of("rule", "rule_id"))
      .then(rows),
    db
      .from("sales_invoices")
      .select("id, number, prefix, series, old_number, contact:counterparties(name)")
      .in("id", of("invoice", "document_id"))
      .then(rows),
    db
      .from("bills")
      .select("id, number, contact:counterparties(name)")
      .in("id", of("bill", "document_id"))
      .then(rows),
  ]);
  const S = W.suggestion;
  return new Map(
    found.flatMap((f): [string, Suggestion][] => {
      const say = (text: string, fields: Record<string, string>): [string, Suggestion][] => [
        [f.line_id, { kind: f.kind as Suggestion["kind"], sure: f.sure, text, fields }],
      ];
      if (f.kind === "entry" || f.kind === "different") {
        const own = entries.filter(
          (e) => e.entry_id === f.entry_id && f.line_nos.includes(e.line_no),
        );
        const [first] = own;
        if (!first) return [];
        const day = show.shortDay(first.entry_date);
        const amount = own.reduce((sum, e) => sum + Number(e.amount), 0);
        return say(
          f.kind === "entry"
            ? S.entry(day, entryName(first))
            : S.different(show.money(Math.abs(amount), currency), day),
          { entries: JSON.stringify(own.map((e) => ({ entry: e.entry_id, line: e.line_no }))) },
        );
      }
      if (f.kind === "rule") {
        const rule = rules.find((r) => r.id === f.rule_id);
        return rule
          ? say(S.rule(rule.category.name), {
              as: "money",
              category_id: rule.category_id,
              ...(rule.contact_id ? { contact: rule.contact_id } : {}),
              ...(rule.memo ? { memo: rule.memo } : {}),
            })
          : [];
      }
      if (f.kind === "invoice") {
        const i = invoices.find((x) => x.id === f.document_id);
        return i
          ? say(S.invoice(invoiceName(i), i.contact.name), { as: "invoice", document: i.id })
          : [];
      }
      const bill = bills.find((x) => x.id === f.document_id);
      return bill
        ? say(S.bill(bill.number ?? "", bill.contact.name), { as: "bill", document: bill.id })
        : [];
    }),
  );
}
