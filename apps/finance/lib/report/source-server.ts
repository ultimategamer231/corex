import "server-only";
import { rows, selectAll } from "@corex/product/queries";
import type { Account } from "../books/copy";
import type { LedgerLine, OpenDoc, StatementLine } from "../books/figures";
import type { FinanceDb } from "../supabase";
import { profitBy } from "./profit";
import type { Source } from "./source";

type Amount = { account_id: string };
/** Figures by account; the database sends large numbers as they are, so they are made numbers. */
const byAccount = <T extends Amount>(list: T[], amount: (row: T) => unknown) =>
  new Map(list.map((r) => [r.account_id, Number(amount(r))]));

/** The figures of the reports, added up in the database (0013_reports.sql). */
export function serverSource(db: FinanceDb): Source {
  let chart: Promise<Account[]> | undefined;
  return {
    chart: () =>
      (chart ??= selectAll((from, to) =>
        db
          .from("chart_accounts")
          .select("id, code, name, type, section, key, currency")
          .order("code")
          .order("id")
          .range(from, to),
      ) as Promise<Account[]>),
    profitAndLoss: async (p, basis) =>
      byAccount(
        await selectAll((from, to) =>
          db
            .rpc("profit_and_loss", { p_from: p.from, p_to: p.to, p_basis: basis })
            .order("account_id")
            .range(from, to),
        ),
        (r) => r.amount,
      ),
    async basisDifference(p) {
      const d = await db
        .rpc("basis_difference", { p_from: p.from, p_to: p.to })
        .single()
        .then(rows);
      return {
        billed: Number(d.billed),
        paid: Number(d.paid),
        invoices_billed: Number(d.invoices_billed),
        invoices_paid: Number(d.invoices_paid),
        bills_billed: Number(d.bills_billed),
        bills_paid: Number(d.bills_paid),
        rates: Number(d.rates),
        salaries_billed: Number(d.salaries_billed),
        salaries_paid: Number(d.salaries_paid),
        spread: Number(d.spread),
        grants: Number(d.grants),
      };
    },
    yearEndAmounts: async (p) =>
      byAccount(
        await selectAll((from, to) =>
          db
            .rpc("year_end_amounts", { p_from: p.from, p_to: p.to })
            .order("account_id")
            .range(from, to),
        ),
        (r) => r.amount,
      ),
    balancesOn: async (day) =>
      byAccount(
        await selectAll((from, to) =>
          db.rpc("balances_on", { p_date: day }).order("account_id").range(from, to),
        ),
        (r) => r.balance,
      ),
    cashFlow: async (p) =>
      (
        await selectAll((from, to) =>
          db
            .rpc("cash_flow", { p_from: p.from, p_to: p.to })
            .order("part")
            .order("account_id")
            .range(from, to),
        )
      ).map((r) => ({ ...r, amount: Number(r.amount) })),
    async profitMonths(p, basis) {
      const months = new Map<string, { month: string; income: number; costs: number }>();
      for (const l of await profitBy(db, p, ["month"], basis)) {
        const month = (l.month ?? "").slice(0, 7);
        const sums = months.get(month) ?? { month, income: 0, costs: 0 };
        sums[l.type === "income" ? "income" : "costs"] += l.amount;
        months.set(month, sums);
      }
      return [...months.values()];
    },
    openOn: async (day, side) =>
      (
        (await selectAll((from, to) =>
          db
            .rpc("open_on", { p_date: day, p_side: side })
            .order("due", { nullsFirst: true })
            .order("document_id")
            .range(from, to),
        )) as OpenDoc[]
      ).map((o) => ({
        ...o,
        // What customers of a shop with its own system owe is no invoice and has no number.
        number: o.issued ? o.number : null,
        open_minor: Number(o.open_minor),
        open_base: Number(o.open_base),
      })),
    salesBy: async (p, basis, by) =>
      (
        await selectAll((from, to) =>
          db
            .rpc("sales_by", { p_from: p.from, p_to: p.to, p_basis: basis, p_by: by })
            .order("id")
            .range(from, to),
        )
      ).map((r) => ({
        id: r.id as string | null,
        name: r.name as string | null,
        quantity: r.quantity === null ? null : Number(r.quantity),
        amount: Number(r.amount),
      })),
    taxSummary: async (p) =>
      (
        await selectAll((from, to) =>
          db
            .rpc("tax_summary", { p_from: p.from, p_to: p.to })
            .order("side", { ascending: false })
            .order("percent", { ascending: false, nullsFirst: false })
            .order("tax_rate_id")
            .order("source", { nullsFirst: true })
            .range(from, to),
        )
      ).map((r) => ({
        side: r.side,
        tax_rate_id: r.tax_rate_id as string | null,
        source: r.source as string | null,
        name: r.name as string | null,
        percent: r.percent === null ? null : Number(r.percent),
        net: Number(r.net),
        tax: Number(r.tax),
        cost: Number(r.cost),
      })),
    ledgerAccounts: async (p) =>
      new Map(
        (
          await selectAll((from, to) =>
            db
              .rpc("ledger_accounts", { p_from: p.from, p_to: p.to })
              .order("account_id")
              .range(from, to),
          )
        ).map((r) => [
          r.account_id,
          {
            before: Number(r.before),
            debit: Number(r.debit),
            credit: Number(r.credit),
            after: Number(r.after),
          },
        ]),
      ),
    ledgerLines: async (account, p) =>
      (
        await selectAll((from, to) =>
          db
            .rpc("ledger_lines", { p_account_id: account, p_from: p.from, p_to: p.to })
            .order("line")
            .range(from, to),
        )
      ).map((l): LedgerLine => ({
        line: l.line,
        entry: l.entry_no as number | null,
        date: l.entry_date,
        what: l.source_kind as string | null,
        memo: l.memo as string | null,
        contact: l.contact as string | null,
        debit: Number(l.debit),
        credit: Number(l.credit),
        balance: Number(l.balance),
      })),
    accountStatement: async (account, p) =>
      (
        await selectAll((from, to) =>
          db
            .rpc("account_statement", { p_account_id: account, p_from: p.from, p_to: p.to })
            .order("line")
            .range(from, to),
        )
      ).map((l): StatementLine => ({
        line: l.line,
        entry: l.entry_id as string | null,
        date: l.entry_date,
        kind: l.kind as string | null,
        what: l.source_kind as string | null,
        memo: l.memo as string | null,
        contact: l.contact as string | null,
        other_side: l.other_side as string | null,
        money_in: Number(l.money_in),
        money_out: Number(l.money_out),
        balance: Number(l.balance),
      })),
  };
}
