import { personName } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { bookingNo } from "./booking";
import type { ClinicDb } from "./supabase";

export const DEPOSIT_TABS = {
  waiting: "To check",
  confirmed: "Received",
  not_found: "Not found",
} as const;
export type DepositTab = keyof typeof DEPOSIT_TABS;

const COLUMNS =
  "id, number, amount_minor, currency, method, reference, status, created_at, checked_at, checked_by, check_note, returned_minor, returned_at, return_reason, admission_id, patients(id, patient_number, first_name, middle_name, last_name), bookings(id, number, full_name, phone, appointments(id, starts_at, status))";

export async function loadDeposits(db: ClinicDb, tab: DepositTab, from: number, to: number) {
  const query = db
    .from("deposits")
    .select(COLUMNS, { count: "exact" })
    .eq("status", tab)
    // The oldest question first; the latest answer first.
    .order(tab === "waiting" ? "created_at" : "checked_at", { ascending: tab === "waiting" })
    .order("id")
    .range(from, to);
  const result = await query;
  const list = rows(result);
  const left = await depositsLeft(
    db,
    list.map((d) => d.id),
  );
  return {
    count: result.count ?? 0,
    list: list.map((d) => ({
      ...d,
      number: depositNo(d.number),
      amount_minor: Number(d.amount_minor),
      left: left.get(d.id) ?? 0,
      name: d.patients ? personName(d.patients) : (d.bookings?.full_name ?? ""),
      who: [d.bookings ? bookingNo(d.bookings.number) : null, d.patients?.patient_number]
        .filter(Boolean)
        .join(", "),
    })),
  };
}
export type DepositRow = Awaited<ReturnType<typeof loadDeposits>>["list"][number];

async function depositsLeft(db: ClinicDb, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const list = rows(await db.from("deposit_balances").select("id, left_minor").in("id", ids));
  return new Map(list.map((b) => [b.id ?? "", Number(b.left_minor ?? 0)]));
}

/** What a patient has paid in before: money to use on a bill, and money nobody has found yet. */
export async function patientDeposits(db: ClinicDb, patientId: string, currency: string) {
  const list = rows(
    await db
      .from("deposit_balances")
      .select("id, reference, status, amount_minor, left_minor")
      .eq("patient_id", patientId)
      .eq("currency", currency)
      .in("status", ["waiting", "confirmed"])
      .order("created_at")
      .order("id"),
  );
  return {
    ready: list
      .filter((d) => d.status === "confirmed" && Number(d.left_minor) > 0)
      .map((d) => ({ id: d.id ?? "", reference: d.reference, left: Number(d.left_minor) })),
    waiting: list.filter((d) => d.status === "waiting").length,
  };
}

/** "DEP-001001", as on the slip. */
export const depositNo = (n: number) => `DEP-${String(n).padStart(6, "0")}`;

type Move = {
  at: string;
  /** Less than zero for money given back. */
  amount: number;
  currency: string;
  method: string;
  name: string;
};
type MoveRow = {
  amount_minor: number;
  returned_minor: number | null;
  currency: string;
  method: string;
  checked_at: string | null;
  returned_at: string | null;
  patients: { first_name: string; middle_name: string | null; last_name: string } | null;
  bookings: { full_name: string } | null;
};

/** Deposits that came in or went back from `start` until `end`: money without a bill. */
export async function depositMoves(db: ClinicDb, start: string, end?: string): Promise<Move[]> {
  const moves = (day: "checked_at" | "returned_at") =>
    selectAll<MoveRow>((from, to) => {
      const query = db
        .from("deposits")
        .select(
          "amount_minor, returned_minor, currency, method, checked_at, returned_at, patients(first_name, middle_name, last_name), bookings(full_name)",
        )
        .eq("status", "confirmed")
        .gte(day, start)
        .order("id")
        .range(from, to);
      return (end ? query.lt(day, end) : query) as unknown as PromiseLike<{
        data: MoveRow[];
        error: null;
      }>;
    });
  const [came, back] = await Promise.all([moves("checked_at"), moves("returned_at")]);
  const move = (r: MoveRow, at: string | null, amount: number): Move => ({
    at: at ?? "",
    amount,
    currency: r.currency,
    method: r.method,
    name: r.patients ? personName(r.patients) : (r.bookings?.full_name ?? ""),
  });
  return [
    ...came.map((r) => move(r, r.checked_at, Number(r.amount_minor))),
    ...back.map((r) => move(r, r.returned_at, -Number(r.returned_minor))),
  ];
}
