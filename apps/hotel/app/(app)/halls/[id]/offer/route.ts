import { renderGuestBillPdf } from "@corex/pdf";
import { formatPhone } from "@corex/core/phone";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { must } from "@/lib/action";
import { shortDay } from "@/lib/days";
import { inBillOrder, localTime, momentWords, whenWords } from "@/lib/events";
import { requireFeature } from "@/lib/feature-state";
import { getSettings, letterhead } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** What the event costs and until when to pay, to give to the family or the company. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  await requireFeature("halls");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [event, settings] = await Promise.all([
    supabase.from("event_list").select("*").eq("id", id).maybeSingle().then(rows),
    getSettings(),
  ]);
  if (!event || event.state === "cancelled") notFound();
  const lines = await selectAll((from, to) => {
    const query = supabase.from("bill_lines").select("id, kind, what, amount_minor, reverses_id");
    return (
      event.bill_id
        ? query.or(`event_id.eq.${id},bill_id.eq.${event.bill_id}`)
        : query.eq("event_id", id)
    )
      .order("created_at")
      .order("id")
      .range(from, to);
  });
  const c = event.currency ?? "USD";
  const gone = new Set(lines.flatMap((l) => (l.reverses_id ? [l.id, l.reverses_id] : [])));
  const shown = inBillOrder(lines.filter((l) => !gone.has(l.id)));
  const day = localTime(event.starts_at ?? "", settings.timezone).day;
  const discount = shown
    .filter((l) => l.kind === "discount")
    .reduce((t, l) => t + l.amount_minor, 0);
  const total = event.total_minor ?? 0;
  const paid = event.paid_minor ?? 0;
  const pdf = await renderGuestBillPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: event.number ?? "",
    title: "Offer",
    whose: "For",
    guest: event.company_name ?? event.contact ?? "",
    stay: event.name ?? "",
    notes: [
      `${event.hall_name}, ${whenWords(event.starts_at ?? "", event.ends_at ?? "", settings.timezone)}`,
      `${event.people} guests`,
      event.phone ? formatPhone(event.phone) : "",
      event.hold_until
        ? `The hall waits for a deposit until ${momentWords(event.hold_until, settings.timezone)}`
        : "",
      event.company_id
        ? "On the invoice of the month"
        : event.pay_by
          ? `Please pay everything until ${shortDay(event.pay_by)}`
          : "",
    ].filter(Boolean),
    lines: shown
      .filter((l) => l.kind !== "discount")
      .map((l) => ({ day: shortDay(day), what: l.what, amount: toMoney(l.amount_minor, c) })),
    discount: discount ? toMoney(discount, c) : null,
    total: toMoney(total, c),
    tax: null,
    payments: [],
    paid: toMoney(paid, c),
    balance: toMoney(total - paid, c),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `Offer-${event.number}.pdf`);
}
