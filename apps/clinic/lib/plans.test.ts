import { describe, expect, it } from "vitest";
import {
  addMonths,
  nextSession,
  offerLink,
  planSummary,
  type PlanSession,
  planTotal,
  splitParts,
} from "./plans";

const items = [
  {
    id: "a",
    position: 1,
    kind: "service",
    description: "Physiotherapy session (PHYS)",
    note: null,
    quantity: 6,
    unit_price_minor: 2000,
    given_at: null,
  },
  {
    id: "b",
    position: 2,
    kind: "product",
    description: "Back support belt (BELT)",
    note: null,
    quantity: 1,
    unit_price_minor: 1200,
    given_at: null,
  },
];
const session = (number: number, over: Partial<PlanSession> = {}): PlanSession => ({
  id: String(number),
  item_id: "a",
  number,
  done_at: null,
  charge_id: null,
  appointments: null,
  ...over,
});

describe("paying in parts", () => {
  it("always adds up to the price", () => {
    for (const total of [13200, 10001, 7, 999_99, 1_000_000])
      for (let n = 2; n <= 12; n++) {
        const parts = splitParts(total, n, "2026-12-24");
        expect(parts).toHaveLength(n);
        expect(parts.reduce((s, p) => s + p.amount_minor, 0)).toBe(total);
      }
    expect(splitParts(13200, 5, "2026-12-24").map((p) => p.amount_minor)).toEqual([
      2800, 2600, 2600, 2600, 2600,
    ]);
  });

  it("stays on the day of the month, or its last day", () => {
    expect(addMonths("2026-12-24", 2)).toBe("2027-02-24");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-30", 1)).toBe("2026-12-30");
  });
});

describe("a plan in words", () => {
  it("says what and how much", () => {
    expect(planTotal(items)).toBe(13200);
    expect(planSummary(items)).toBe("6 times Physiotherapy session, Back support belt");
  });

  it("writes the offer for WhatsApp, without a number no link", () => {
    const plan = { currency: "USD", plan_items: items };
    const url = offerLink("0770001234", { patient: "Boima", org: "Corex Medical Center", plan });
    const text = new URL(url ?? "").searchParams.get("text");
    expect(url).toContain("wa.me/231770001234");
    expect(text).toContain("6 x Physiotherapy session: US$120.00");
    expect(text).toContain("Total: US$132.00");
    expect(offerLink(null, { patient: "Boima", org: "Corex", plan })).toBeNull();
  });

  it("does the session the patient came for before the first one left", () => {
    const came = { id: "x", starts_at: "", clinician_id: "", status: "checked_in" };
    const all = [session(1, { done_at: "x" }), session(2), session(3, { appointments: came })];
    expect(nextSession(all)?.number).toBe(3);
    expect(nextSession(all.slice(0, 2))?.number).toBe(2);
    expect(nextSession(all.slice(0, 1))).toBeUndefined();
  });
});
