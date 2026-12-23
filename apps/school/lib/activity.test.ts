import { describe, expect, it } from "vitest";
import {
  activityFilters,
  type Change,
  describe as inWords,
  differences,
  mainChange,
  sentence,
} from "./activity";

const change = (c: Partial<Change> & { table: string; action: string }): Change => ({
  count: 1,
  before: null,
  after: null,
  reason: null,
  student_id: null,
  student: null,
  class: null,
  subject: null,
  period: null,
  ...c,
});

describe("sentences", () => {
  const sheet = {
    table: "period_scores",
    count: 33,
    class: "Grade 11 A",
    subject: "Mathematics",
    period: "Period 2",
  };
  it.each([
    [
      change({
        ...sheet,
        action: "update",
        before: { status: "draft" },
        after: { status: "submitted" },
      }),
      "submitted Grade 11 A Mathematics, Period 2 for approval",
    ],
    [
      change({
        ...sheet,
        action: "update",
        before: { status: "submitted" },
        after: { status: "draft" },
      }),
      "sent back Grade 11 A Mathematics, Period 2",
    ],
    [
      change({
        ...sheet,
        action: "update",
        before: { status: "locked" },
        after: { status: "draft" },
      }),
      "reopened Grade 11 A Mathematics, Period 2",
    ],
    [
      change({ ...sheet, action: "approve", after: { status: "approved" } }),
      "approved Grade 11 A Mathematics, Period 2",
    ],
    [
      change({
        ...sheet,
        action: "update",
        count: 1,
        before: { status: "draft" },
        after: { status: "draft" },
      }),
      "changed 1 grade for Grade 11 A Mathematics, Period 2",
    ],
    [
      change({
        table: "payment_checks",
        action: "update",
        student: "Kebeh Doe",
        before: { status: "waiting" },
        after: { status: "confirmed", amount_minor: 7500, currency: "USD", method: "bank" },
      }),
      "confirmed a US$75.00 bank transfer for Kebeh Doe",
    ],
    [
      change({
        table: "payments",
        action: "create",
        student: "Kebeh Doe",
        after: { status: "posted", amount_minor: 50000, currency: "LRD", method: "cash" },
      }),
      "recorded a L$500.00 cash payment for Kebeh Doe",
    ],
    [
      change({
        table: "students",
        action: "create",
        after: { first_name: "Martha", last_name: "Tokpa" },
      }),
      "admitted Martha Tokpa",
    ],
    [
      change({
        table: "attendance",
        action: "create",
        count: 31,
        class: "ABC A",
        after: { date: "2026-12-22" },
      }),
      "took attendance for ABC A on 22 Dec 2026",
    ],
    [
      change({
        table: "memberships",
        action: "create",
        after: { display_name: "Musa Kromah", role: "bursar" },
      }),
      "gave Musa Kromah the role Finance Admin",
    ],
    [
      change({ table: "announcements", action: "delete", before: { title: "PTA meeting" } }),
      'removed the announcement "PTA meeting"',
    ],
    [
      change({ table: "somewhere_new", action: "update", count: 2 }),
      "changed 2 records (somewhere new)",
    ],
  ])("%#: %s", (c, words) => {
    expect(sentence(c)).toBe(words);
  });

  it("the most telling change speaks for a step that touched several tables", () => {
    const admission = [
      change({ table: "admission_drafts", action: "delete" }),
      change({ table: "guardians", action: "create" }),
      change({ table: "student_placements", action: "create" }),
      change({ table: "students", action: "create", after: { first_name: "Martha" } }),
    ];
    expect(mainChange(admission)?.table).toBe("students");
    const approval = [
      change({ table: "period_scores", action: "update", after: { status: "locked" } }),
      change({ table: "period_scores", action: "approve", after: { status: "approved" } }),
    ];
    expect(mainChange(approval)?.action).toBe("approve");
    expect(mainChange([])).toBeUndefined();
  });
});

describe("what changed", () => {
  it("shows old and new values of one record, never ids", () => {
    const c = change({
      table: "students",
      action: "update",
      before: { id: "1", phone: null, address: "Sinkor", guardian_id: "a", is_seed: true },
      after: { id: "2", phone: "0770", address: "Sinkor", guardian_id: "b", is_seed: false },
    });
    expect(differences(c)).toEqual([{ label: "Phone", from: "empty", to: "0770" }]);
    expect(differences({ ...c, count: 2 })).toEqual([]);
  });

  it("names a change without an account, and keeps its reason", () => {
    const entry = inWords({
      at: "2026-12-22T10:15:00.123456+00:00",
      actor_id: null,
      actor_name: null,
      changes: [
        change({
          table: "payment_checks",
          action: "update",
          student_id: "s1",
          student: "Kebeh Doe",
          after: {
            status: "rejected",
            amount_minor: 100,
            currency: "USD",
            method: "mobile_money",
            reject_reason: "Not on the statement",
          },
        }),
      ],
    });
    expect(entry).toMatchObject({
      who: "The system",
      what: "rejected a US$1.00 mobile money payment for Kebeh Doe",
      reason: "Not on the statement",
      href: "/students/s1",
    });
  });
});

describe("filters", () => {
  it("keeps what it knows and drops the rest", () => {
    expect(
      activityFilters({
        area: "grades",
        from: "2026-12-01",
        to: "2026-13-45",
        person: "1 or 1=1",
        before: "nonsense",
      }),
    ).toEqual({ area: "grades", from: "2026-12-01" });
    expect(activityFilters({ area: "constructor" })).toEqual({});
    expect(activityFilters({ area: "sign-ins" })).toEqual({ area: "sign-ins" });
  });
});
