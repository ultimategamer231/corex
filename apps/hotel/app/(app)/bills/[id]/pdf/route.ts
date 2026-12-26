import { renderGuestBillPdf } from "@corex/pdf";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { must } from "@/lib/action";
import { getBill } from "@/lib/bill";
import { shortDay, stayWords } from "@/lib/days";
import { methodName } from "@/lib/money";
import { getSettings, letterhead } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";

/** The bill as it is now, to print or send. Lines that were taken back stay out of it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [bill, lines, payments, settings, rules] = await Promise.all([
    getBill(id),
    selectAll((from, to) =>
      supabase
        .from("bill_lines")
        .select(
          "id, kind, what, night, day, amount_minor, tax_minor, reverses_id, booking_rooms (guest_name), bookings (guests (name))",
        )
        .eq("bill_id", id)
        .order("created_at")
        .order("night", { nullsFirst: true })
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      supabase
        .from("bill_payments")
        .select(
          "id, kind, method, currency, amount_minor, counts_minor, receipt, day, reverses_id, state",
        )
        .eq("bill_id", id)
        .eq("state", "counted")
        .order("taken_at")
        .order("id")
        .range(from, to),
    ),
    getSettings(),
    getRules(),
  ]);
  if (!bill) notFound();
  const firm = bill.company_id
    ? await supabase
        .from("companies")
        .select("address, contact")
        .eq("id", bill.company_id)
        .maybeSingle()
        .then(rows)
    : null;
  const c = bill.currency;
  const gone = new Set(lines.flatMap((l) => (l.reverses_id ? [l.id, l.reverses_id] : [])));
  const undone = new Set(payments.flatMap((p) => (p.reverses_id ? [p.id, p.reverses_id] : [])));
  const pdf = await renderGuestBillPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: bill.number,
    ...(firm
      ? {
          title: "Invoice",
          whose: "Company",
          notes: [
            firm.contact ?? "",
            firm.address ?? "",
            bill.due ? `Please pay until ${shortDay(bill.due)}` : "",
          ].filter(Boolean),
        }
      : {}),
    guest: bill.guest_name,
    stay:
      bill.kind === "stay"
        ? `${bill.room_numbers?.includes(",") ? "Rooms" : "Room"} ${bill.room_numbers}, ${stayWords(
            bill.from_date ?? "",
            bill.until_date ?? "",
            bill.from_date === bill.until_date,
          )}`
        : (bill.detail ?? ""),
    lines: lines
      .filter((l) => l.kind !== "discount" && !gone.has(l.id))
      .map((l) => ({
        day: shortDay(l.night ?? l.day),
        what: l.what,
        who: l.bookings ? (l.booking_rooms?.guest_name ?? l.bookings.guests.name) : undefined,
        amount: toMoney(l.amount_minor, c),
      })),
    discount: bill.discount_minor ? toMoney(bill.discount_minor, c) : null,
    total: toMoney((bill.charged_minor ?? 0) + (bill.discount_minor ?? 0), c),
    tax: bill.tax_minor ? { name: rules.tax_name, amount: toMoney(bill.tax_minor, c) } : null,
    payments: payments
      .filter((p) => !undone.has(p.id))
      .map((p) => ({
        day: shortDay(p.day),
        how:
          p.kind === "refund"
            ? `Given back, ${methodName(p.method).toLowerCase()}`
            : methodName(p.method),
        receipt: p.receipt,
        amount: toMoney(p.amount_minor, p.currency),
        counts: toMoney(p.counts_minor, c),
      })),
    paid: toMoney(bill.paid_minor, c),
    balance: toMoney(bill.balance_minor, c),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `${firm ? "Invoice" : "Bill"}-${bill.number}.pdf`);
}
