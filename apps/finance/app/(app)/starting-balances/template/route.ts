import { buildXlsx, XLSX_TYPE } from "@corex/core/xlsx";
import type { NextRequest } from "next/server";
import { getBusiness } from "@/lib/business";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { loadStartingAccounts } from "@/lib/starting-data";
import { words } from "@/words";

const W = words.starting;
const S = W.sheet;

/** The file to fill in, with this business's own accounts in it. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(MANAGER);
  const { main_currency: main } = await getBusiness();
  const open = request.nextUrl.searchParams.get("what") === "open";
  const { offered } = await loadStartingAccounts(supabase);
  const file = open
    ? buildXlsx({
        name: W.openFile,
        columns: [S.customer, S.number, S.date, S.due, S.currency, S.amount],
        rows: [],
      })
    : buildXlsx({
        name: W.balancesFile,
        columns: [S.code, S.account, S.currency, S.debit, S.credit, `${S.worth} (${main})`],
        rows: offered.map((a) => [a.code, a.name, a.currency ?? main, "", "", ""]),
      });
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="${open ? "unpaid-invoices" : "starting-balances"}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
