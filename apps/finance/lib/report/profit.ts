import { selectAll } from "@corex/product/queries";
import type { Period } from "@corex/product/report-table";
import type { FinanceDb } from "../supabase";
import type { Basis } from "../report-request";

export type ProfitLine = {
  month: string | null;
  account_id: string | null;
  contact_id: string | null;
  type: "income" | "cost";
  amount: number;
};

/** Income and costs of a period in the main currency, added up in the database (FIN-31). */
export async function profitBy(
  db: FinanceDb,
  period: Period,
  by: ("month" | "account" | "contact")[],
  basis: Basis = "paid",
): Promise<ProfitLine[]> {
  const data = await selectAll((from, to) =>
    db
      .rpc("profit_by", { p_from: period.from, p_to: period.to, p_basis: basis, p_by: by })
      .order("month")
      .order("type")
      .order("account_id")
      .order("contact_id")
      .range(from, to),
  );
  return data.map(({ amount_minor, ...line }) => ({
    ...line,
    type: line.type as ProfitLine["type"],
    amount: Number(amount_minor),
  }));
}
