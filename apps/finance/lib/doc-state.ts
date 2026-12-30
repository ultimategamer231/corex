// The states of invoices and bills in words, on the server and on a device.
import { words } from "@/words";

const W = words.selling;
const B = words.buying;

export type Look = "done" | "waits" | "wrong" | "quiet";
export function invoiceState(status: string, late: boolean): { look: Look; label: string } {
  if (late) return { look: "wrong", label: W.state.late };
  const label = W.state[status as keyof typeof W.state];
  const look: Record<string, Look> = {
    paid: "done",
    issued: "waits",
    partially_paid: "waits",
    void: "quiet",
  };
  return { look: look[status] ?? "quiet", label };
}

export type BillStatus = Exclude<keyof typeof B.state, "late">;
export function billState(status: string, late: boolean): { look: Look; label: string } {
  if (late) return { look: "wrong", label: B.state.late };
  const look: Record<string, Look> = { paid: "done", booked: "waits", partially_paid: "waits" };
  return { look: look[status] ?? "quiet", label: B.state[status as BillStatus] };
}
export const waitsForMoney = (status: string) => status === "booked" || status === "partially_paid";

/** What a bill is called in a list: the number of the supplier, or that it has none. */
export const billName = (number: string | null) => number ?? B.noNumber;
