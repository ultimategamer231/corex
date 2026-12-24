import { selectAll } from "@corex/product/queries";
import { getBranches } from "./branches";
import { type Expense, monthDays } from "./spending";
import type { ChurchDb } from "./supabase";

/** The expenses of a month in the branch somebody looks at; the open ones too when asked. */
export async function monthExpenses(
  supabase: ChurchDb,
  month: string,
  open: boolean,
): Promise<Expense[]> {
  const { from, until } = monthDays(month);
  const branch = (await getBranches()).current?.id;
  const list = await selectAll((start, end) => {
    const query = supabase.rpc("expense_list", { p_from: from, p_until: until, p_open: open });
    return (branch ? query.eq("branch_id", branch) : query)
      .order("asked_at", { ascending: false })
      .order("id")
      .range(start, end);
  });
  return list as Expense[];
}
