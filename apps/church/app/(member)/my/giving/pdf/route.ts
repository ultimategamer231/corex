import { renderStatementsPdf } from "@corex/pdf";
import { todayIso } from "@corex/product/format";
import { pdfResponse } from "@corex/product/pdf";
import { requireNotClosed } from "@corex/product/subscription";
import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { CURRENCY_NAME } from "@/lib/giving";
import { getChurch, getMe, getMyGiving, phoneHash, withinLimit } from "@/lib/my";
import { ownStatement, yearsToShow } from "@/lib/my-page";
import { amountsOf, COLUMNS, notesFor, periodWords } from "@/lib/statements";

export const maxDuration = 60;

/** The member's own giving statement for one year. */
export async function GET(request: NextRequest) {
  // The member pages' layout does not run for a file.
  await requireNotClosed();
  const [church, me, hash] = await Promise.all([getChurch(), getMe(), phoneHash()]);
  if (!me?.giving_open || !hash) redirect("/my/giving");
  const today = todayIso(church.timezone);
  const years = yearsToShow(today);
  const year = request.nextUrl.searchParams.get("year") ?? years[0] ?? "";
  if (!years.includes(year)) notFound();
  if (!(await withinLimit("statement", 30, hash)))
    return new Response("Too many tries. Wait a few minutes and try again.", { status: 429 });
  const giving = await getMyGiving(year);
  if (!giving) redirect("/my/giving");
  const statement = ownStatement(me, giving.gifts);
  const period = { from: `${year}-01-01`, to: year === years[0] ? today : `${year}-12-31` };
  const pdf = await renderStatementsPdf({
    org: church.letterhead,
    timezone: church.timezone,
    period: periodWords(period),
    columns: COLUMNS.map((c) => CURRENCY_NAME[c]),
    members: [
      {
        name: statement.name,
        number: statement.number,
        rows: statement.rows.map((r) => ({ type: r.type, amounts: amountsOf(r.sums) })),
        total: amountsOf(statement.total),
        notes: notesFor(giving.pledges, period, today),
      },
    ],
    signer: { name: null, detail: "Treasurer" },
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `giving-statement-${year}.pdf`);
}
