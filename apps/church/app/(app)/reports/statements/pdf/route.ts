import { renderStatementsPdf } from "@corex/pdf";
import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { todayIso } from "@corex/product/format";
import { pdfResponse } from "@corex/product/pdf";
import { selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { CURRENCY_NAME } from "@/lib/giving";
import { getSettings, letterhead } from "@/lib/org";
import { statementAccess } from "@/lib/report-access";
import { readReportRequest } from "@/lib/reports";
import type { Pledge } from "@/lib/spending";
import { amountsOf, COLUMNS, notesFor, periodWords } from "@/lib/statements";
import { gaveElsewhere, memberStatement, periodStatements } from "@/lib/statement-data";

export const maxDuration = 60;

/** More pages than this take too long for one file. */
const MOST = 1000;
const refused = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** One member's giving statement (`member`), or everybody's in one PDF. */
export async function GET(request: NextRequest) {
  const access = await statementAccess();
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const [settings, branches, org] = await Promise.all([getSettings(), getBranches(), letterhead()]);
  const today = todayIso(settings.timezone);
  const wanted = readReportRequest({ ...params, report: "statements" }, access, today);
  if (!wanted) notFound();
  const context = { db: access.supabase, branches, today };
  const one = params.member;
  if (one && !z.uuid().safeParse(one).success) notFound();
  const list = one
    ? [await memberStatement(one, wanted.period, context)].filter((s) => s !== null)
    : await periodStatements(wanted.period, context);
  if (list.length === 0)
    return one ? notFound() : refused("Nobody gave with their name in these dates.", 404);
  if (!one && demoInstance() && list.length > DEMO_EXPORT_ROWS)
    return refused(
      `Demo exports are limited to ${DEMO_EXPORT_ROWS} members. Choose a shorter period.`,
      403,
    );
  if (list.length > MOST)
    return refused(
      `These are ${list.length.toLocaleString("en-US")} pages. Choose one branch or a shorter period: 1,000 fit in one file.`,
      400,
    );
  const [pledges, elsewhere] = await Promise.all([
    selectAll((from, to) =>
      access.supabase
        .rpc("pledge_list", one ? { p_member: one } : {})
        .order("id")
        .range(from, to),
    ).then((r) => r as Pledge[]),
    gaveElsewhere(wanted.period, context),
  ]);
  const pdf = await renderStatementsPdf({
    org,
    timezone: settings.timezone,
    period: periodWords(wanted.period),
    columns: COLUMNS.map((c) => CURRENCY_NAME[c]),
    members: list.map((s) => ({
      name: s.name,
      number: s.number,
      rows: s.rows.map((r) => ({ type: r.type, amounts: amountsOf(r.sums) })),
      total: amountsOf(s.total),
      notes: notesFor(
        pledges.filter((p) => p.member_id === s.id),
        wanted.period,
        today,
        elsewhere.has(s.id),
      ),
    })),
    signer: { name: access.treasurer ? access.member.displayName : null, detail: "Treasurer" },
    generatedAt: new Date(),
  });
  const dates = `${wanted.period.from}-${wanted.period.to}`;
  return pdfResponse(
    pdf,
    one ? `statement-${list[0]?.number}-${dates}.pdf` : `giving-statements-${dates}.pdf`,
  );
}
