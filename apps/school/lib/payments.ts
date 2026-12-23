// Reads for the payments pages (packages/db/school/migrations/0010_payments.sql).
import { rows } from "./queries";
import type { SchoolDb } from "./supabase";

export const METHOD = {
  cash: "Cash",
  mobile_money: "Mobile money",
  bank: "Bank transfer",
  other: "Other",
} as const;

export const methodLabel = (method: string | null) =>
  METHOD[method as keyof typeof METHOD] ?? method ?? "-";

export const PAYMENT_TABS = ["waiting", "confirmed", "rejected", "all"] as const;
export type PaymentTab = (typeof PAYMENT_TABS)[number];

export const PAYMENT_TAB_LABEL: Record<PaymentTab, string> = {
  waiting: "Waiting for a check",
  confirmed: "Confirmed",
  rejected: "Rejected",
  all: "All",
};

/** The tab in the page's address; without one, what waits, or everything when nothing can. */
export function paymentTab(show: string | undefined, paymentsWait: boolean): PaymentTab {
  return PAYMENT_TABS.find((t) => t === show) ?? (paymentsWait ? "waiting" : "all");
}

const COLUMNS =
  "id, status, invoice_id, invoice_number, student_id, first_name, middle_name, last_name, class, amount_minor, currency, method, reference, received_at, reason, entered_by, decided_by, decided_at, receipt_id, receipt_number";

/** Payments of a tab, newest first; what waits is oldest first, to be checked in order. */
export function findPayments(db: SchoolDb, tab: PaymentTab, words: string[] = []) {
  let query = db.from("payment_list").select(COLUMNS, { count: "exact" });
  if (tab !== "all") query = query.eq("status", tab);
  for (const w of words) query = query.like("search_text", `%${w}%`);
  return query.order("received_at", { ascending: tab === "waiting" }).order("id");
}

export const onePayment = (db: SchoolDb, id: string) =>
  db.from("payment_list").select(COLUMNS).eq("id", id).maybeSingle();

export const receiptLabel = (n: number | null) =>
  n === null ? "-" : `RCT-${String(n).padStart(6, "0")}`;

/** For families: what the school still checks, and what it turned down in the last month. */
export function familyChecks(db: SchoolDb, students: string[], now = new Date()) {
  const month = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  return db
    .from("payment_list")
    .select("id, student_id, status, amount_minor, currency, method, reference, reason")
    .in("student_id", students)
    .or(`status.eq.waiting,and(status.eq.rejected,decided_at.gte.${month})`)
    .order("received_at", { ascending: false })
    .order("id")
    .then(rows);
}
