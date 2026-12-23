import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { date, personName, todayIso } from "@corex/product/format";
import { reportResponse } from "@corex/product/report-export";
import type { Cell } from "@corex/product/report-table";
import type { NextRequest } from "next/server";
import { invoiceLabel } from "@/components/invoice-table";
import { requireEdition } from "@/lib/edition";
import { schoolEnv } from "@/lib/env";
import { getSettings, letterhead } from "@/lib/org";
import {
  findPayments,
  methodLabel,
  PAYMENT_TAB_LABEL,
  paymentTab,
  receiptLabel,
} from "@/lib/payments";
import { searchWords } from "@/lib/people";
import { selectAll } from "@/lib/queries";
import { MONEY } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";

/** The payments of a tab as an Excel file, with the same search as the screen. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireRoles(MONEY);
  requireEdition("highschool");
  const query = request.nextUrl.searchParams;
  const tab = paymentTab(query.get("show") ?? undefined, (await getRules()).paymentsWait);
  const words = searchWords(query.get("q") ?? undefined);
  const { demo } = schoolEnv();
  let total = 0;
  const payments = await selectAll(async (from, to) => {
    const page = await findPayments(supabase, tab, words).range(
      from,
      demo ? DEMO_EXPORT_ROWS - 1 : to,
    );
    total = page.count ?? 0;
    return page;
  });
  const settings = await getSettings();
  return reportResponse({
    table: {
      slug: "payments",
      title: "Payments",
      subtitle:
        payments.length < total
          ? `${PAYMENT_TAB_LABEL[tab]}: the first ${payments.length} of ${total}. A demo export is short.`
          : `${PAYMENT_TAB_LABEL[tab]}: ${total} ${total === 1 ? "payment" : "payments"}`,
      columns: [
        { label: "Received" },
        { label: "Student" },
        { label: "Class" },
        { label: "Invoice" },
        { label: "Paid by" },
        { label: "Reference" },
        { label: "State" },
        { label: "Amount", numeric: true },
        { label: "Receipt" },
        { label: "Reason" },
      ],
      rows: payments.map((p): Cell[] => [
        date(p.received_at, settings.timezone),
        personName({
          first_name: p.first_name ?? "",
          middle_name: p.middle_name,
          last_name: p.last_name ?? "",
        }),
        p.class ?? "",
        invoiceLabel(p.invoice_number),
        methodLabel(p.method),
        p.reference ?? "",
        p.status ?? "",
        { minor: p.amount_minor ?? 0, currency: p.currency ?? "USD" },
        p.receipt_number === null ? "" : receiptLabel(p.receipt_number),
        p.reason ?? "",
      ]),
    },
    params: { format: "xlsx", from: todayIso(settings.timezone) },
    org: await letterhead(),
    timezone: settings.timezone,
    demo,
  });
}
