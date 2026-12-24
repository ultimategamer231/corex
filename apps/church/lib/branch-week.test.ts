import { describe, expect, it, vi } from "vitest";
import { type BranchWeek, branchWeek, lastSunday, offeringOf } from "./branch-week";
import { usually } from "./reports";
import type { ChurchDb } from "./supabase";

const row = (more: Partial<BranchWeek>) => ({ days: 0, open_days: 0, closed_days: 0, ...more });

/** A database that answers each week in turn and remembers what was asked. */
function fakeDb(...answers: object[][]) {
  const rpc = vi.fn((_name: string, _args: object) => {
    const answer = { data: answers.shift() ?? [], error: null };
    const query = { order: () => query, range: () => Promise.resolve(answer) };
    return query;
  });
  return { db: { rpc } as unknown as ChurchDb, rpc };
}

describe("the week of the branches", () => {
  it("ends on the last Sunday", () => {
    expect(lastSunday("2026-12-20")).toBe("2026-12-20");
    expect(lastSunday("2026-12-23")).toBe("2026-12-20");
    expect(lastSunday("2026-12-26")).toBe("2026-12-20");
    expect(lastSunday("2027-01-02")).toBe("2026-12-27");
  });

  it("is last week's on a Sunday before anybody came", async () => {
    const { db, rpc } = fakeDb([row({})], [row({ days: 1 })]);
    expect((await branchWeek(db, "2026-12-20")).sunday).toBe("2026-12-13");
    expect(rpc.mock.calls.map(([, args]) => args)).toEqual([
      { p_from: "2026-12-14", p_until: "2026-12-20" },
      { p_from: "2026-12-07", p_until: "2026-12-13" },
    ]);
  });

  it("is this week's once somebody came or an offering is open, and on other days", async () => {
    for (const [today, first] of [
      ["2026-12-20", row({ days: 1 })],
      ["2026-12-20", row({ open_days: 1 })],
      ["2026-12-23", row({})],
    ] as const) {
      const { db, rpc } = fakeDb([first]);
      expect((await branchWeek(db, today)).sunday).toBe("2026-12-20");
      expect(rpc).toHaveBeenCalledTimes(1);
    }
  });

  it("calls an offering closed only when no count of that week is open", () => {
    expect(offeringOf({ open_days: 0, closed_days: 0 })).toBe("none");
    expect(offeringOf({ open_days: 0, closed_days: 2 })).toBe("closed");
    expect(offeringOf({ open_days: 1, closed_days: 1 })).toBe("waiting");
  });

  it("says how many usually come", () => {
    expect(usually({ days: 0, people: 0 })).toBe(0);
    expect(usually({ days: 4, people: 10 })).toBe(3);
  });
});
