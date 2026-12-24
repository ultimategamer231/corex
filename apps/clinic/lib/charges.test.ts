import { describe, expect, it } from "vitest";
import { groupCharges, splitDue } from "./charges";

const row = (id: string, patient: string, over: object = {}) => ({
  id,
  patient_id: patient,
  description: "Consultation",
  quantity: 1,
  unit_price_minor: 1500,
  currency: "USD",
  source: "consultation",
  due_on: null as string | null,
  encounter_id: null,
  created_at: `2026-12-24T09:0${id}:00Z`,
  patients: { patient_number: `PT-${patient}`, first_name: "A", middle_name: null, last_name: "B" },
  queue_entries: { status: "waiting", encounter_id: null, emergency_at: null },
  ...over,
});

describe("what patients owe for", () => {
  it("never adds two currencies together", () => {
    const groups = groupCharges(
      [row("1", "a"), row("2", "a", { currency: "LRD", unit_price_minor: 100000 }), row("3", "a")],
      true,
    );
    expect(groups.map((g) => [g.currency, g.total, g.items.length])).toEqual([
      ["USD", 3000, 2],
      ["LRD", 100000, 1],
    ]);
  });

  it("puts patients who wait for the payment first, but not emergencies", () => {
    const seen = { queue_entries: { status: "done", encounter_id: "v", emergency_at: null } };
    const urgent = { queue_entries: { status: "waiting", encounter_id: null, emergency_at: "x" } };
    const rows = [row("1", "a", seen), row("2", "b", urgent), row("3", "c")];
    expect(groupCharges(rows, true).map((g) => [g.patientId, g.waiting])).toEqual([
      ["c", true],
      ["a", false],
      ["b", false],
    ]);
    expect(groupCharges(rows, false).some((g) => g.waiting)).toBe(false);
  });

  it("keeps payments of a plan that come later apart, and names the late ones", () => {
    const part = (id: string, due_on: string) => row(id, "a", { source: "plan_part", due_on });
    const all = [
      row("1", "a"),
      part("2", "2026-12-20"),
      part("3", "2026-12-24"),
      part("4", "2027-01-24"),
    ];
    const { now, later } = splitDue(all, "2026-12-24");
    expect([now.length, later.length]).toEqual([3, 1]);
    expect(groupCharges(now, false, "2026-12-24")[0]?.late).toBe("2026-12-20");
    expect(groupCharges(later, false, "2026-12-24")[0]?.late).toBeNull();
  });
});
