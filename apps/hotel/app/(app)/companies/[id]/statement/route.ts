import { renderAccountStatementPdf } from "@corex/pdf";
import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { must } from "@/lib/action";
import { statement } from "@/lib/companies";
import { shortDay } from "@/lib/days";
import { requireFeature } from "@/lib/feature-state";
import { methodName } from "@/lib/money";
import { getSettings, letterhead } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

/** What the company was asked to pay in a year, what it paid, and what is left. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  await requireFeature("companies");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const today = await getToday();
  const asked = new URL(request.url).searchParams.get("year") ?? "";
  const year = /^20\d\d$/.test(asked) ? Number(asked) : Number(today.slice(0, 4));
  const [company, invoices, settings] = await Promise.all([
    supabase
      .from("company_list")
      .select("name, contact, address, currency, running_minor")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    selectAll((from, to) =>
      supabase
        .from("company_invoices")
        .select("id, number, month, sent_at, total_minor")
        .eq("company_id", id)
        .order("month")
        .range(from, to),
    ),
    getSettings(),
  ]);
  if (!company?.name) notFound();
  const payments =
    invoices.length === 0
      ? []
      : await selectAll((from, to) =>
          supabase
            .from("bill_payments")
            .select(
              "id, kind, method, currency, amount_minor, counts_minor, receipt, day, bills!inner (company_id)",
            )
            .eq("bills.company_id", id)
            .eq("state", "counted")
            .order("day")
            .order("id")
            .range(from, to),
        );
  const c = company.currency ?? settings.baseCurrency;
  const dayOf = (at: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: settings.timezone }).format(new Date(at));
  const s = statement(
    invoices.map((i) => ({
      number: i.number ?? "",
      month: i.month ?? "",
      sent: i.sent_at ? dayOf(i.sent_at) : null,
      total: i.total_minor ?? 0,
    })),
    payments.map((p) => ({
      day: p.day,
      what: `${p.kind === "payment" ? "" : p.kind === "refund" ? "Given back, " : "Taken back, "}${methodName(p.method)}, receipt ${p.receipt}${
        p.currency === c ? "" : `, ${money(p.amount_minor, p.currency)}`
      }`,
      counts: p.counts_minor,
    })),
    year,
  );
  const last = today < `${year}-12-31` ? today : `${year}-12-31`;
  const pdf = await renderAccountStatementPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    company: company.name,
    notes: [company.contact ?? "", company.address ?? ""].filter(Boolean),
    period: `${shortDay(`${year}-01-01`)} to ${shortDay(last)} ${year}`,
    before: toMoney(s.before, c),
    rows: s.rows.map((r) => ({
      day: shortDay(r.day),
      what: r.what,
      charged: r.charged ? toMoney(r.charged, c) : null,
      paid: r.paid ? toMoney(r.paid, c) : null,
      balance: toMoney(r.balance, c),
    })),
    charged: toMoney(s.charged, c),
    paid: toMoney(s.paid, c),
    balance: toMoney(s.balance, c),
    coming: company.running_minor
      ? `${money(company.running_minor, c)} is not on a sent invoice yet and not in this statement.`
      : null,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `Statement-${company.name}-${year}.pdf`);
}
