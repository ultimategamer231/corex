import { rows } from "@corex/product/queries";
import type { Period } from "@corex/product/report-table";
import type { Branches } from "./branches";
import { readStatements } from "./reports";
import { type Statement, statements } from "./statements";
import type { ChurchDb } from "./supabase";

type Context = { db: ChurchDb; branches: Branches; today: string };

export async function periodStatements(period: Period, context: Context): Promise<Statement[]> {
  return statements(await readStatements(period, context));
}

/** One member's, also when they gave nothing in these dates. Null for somebody else's member. */
export async function memberStatement(
  id: string,
  period: Period,
  context: Context,
): Promise<Statement | null> {
  const [lines, member] = await Promise.all([
    readStatements(period, context, id),
    context.db.rpc("member_name", { p_member: id }).then((r) => rows(r).at(0)),
  ]);
  if (!member) return null;
  return (
    statements(lines)[0] ?? {
      id,
      name: member.name,
      number: member.number,
      rows: [],
      total: { LRD: 0, USD: 0 },
    }
  );
}
