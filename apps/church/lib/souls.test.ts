import { describe, expect, it } from "vitest";
import {
  askedFor,
  boardLine,
  byDue,
  type Contact,
  howMet,
  nextStage,
  nextWords,
  quarterStart,
  splitName,
} from "./souls";

const contact: Contact = {
  id: "1",
  branch_id: "b",
  name: "Patience Zeon",
  phone: null,
  address: null,
  met_where: null,
  met_on: "2026-12-20",
  from_service: "Sunday service",
  invited_by: "Grace Toe",
  wants: [],
  department_id: null,
  team: null,
  follower: null,
  follower_name: null,
  mine: false,
  stage: "new",
  stage_on: "2026-12-20",
  next_step: "call",
  next_on: "2026-12-26",
  late: false,
  member_id: null,
  member_number: null,
  reason: null,
  visits: 0,
  came: 0,
  last_note: null,
  last_on: null,
};

describe("soul-winning words", () => {
  it("says how somebody was met", () => {
    expect(howMet(contact)).toBe("Guest on 20 Dec, invited by Grace Toe");
    expect(howMet({ ...contact, from_service: null, invited_by: null })).toBe("Met on 20 Dec");
    expect(
      howMet({ ...contact, from_service: null, invited_by: null, met_where: "Red Light" }),
    ).toBe("Red Light");
  });

  it("says what they asked for", () => {
    expect(askedFor(contact)).toBeNull();
    expect(askedFor({ wants: ["visit", "prayer"] })).toBe("a call or visit and prayer");
  });

  it("shows the line that matters at each stage", () => {
    expect(boardLine({ ...contact, last_note: "Asked for prayer" })).toBe("Asked for prayer");
    expect(boardLine({ ...contact, stage: "visiting", visits: 3, came: 1 })).toBe(
      "3 visits, came 1 time",
    );
    expect(boardLine({ ...contact, stage: "joined", member_number: "CCC-0477" })).toBe(
      "Now CCC-0477, all notes kept",
    );
  });

  it("says what comes next, and when it was missed", () => {
    expect(nextWords(contact)).toBe("Call on 26 Dec");
    expect(nextWords({ ...contact, late: true })).toBe("Call was due 26 Dec");
    expect(nextWords({ ...contact, next_step: null, next_on: null })).toBe("Nothing planned");
    expect(nextStage("contacted")).toBe("visiting");
    expect([nextStage("ready"), nextStage("joined"), nextStage("stopped")]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("puts the most urgent first", () => {
    const plan = { ...contact, id: "2", next_on: null };
    const early = { ...contact, id: "3", next_on: "2026-12-20" };
    expect([plan, contact, early].toSorted(byDue).map((c) => c.id)).toEqual(["3", "1", "2"]);
  });

  it("knows quarters and names", () => {
    expect([quarterStart("2026-12-23"), quarterStart("2026-03-31")]).toEqual([
      "2026-10-01",
      "2026-01-01",
    ]);
    expect(splitName("Mary Ann Toe")).toEqual({ first: "Mary Ann", last: "Toe" });
    expect(splitName("Patience")).toEqual({ first: "Patience", last: "" });
  });
});
