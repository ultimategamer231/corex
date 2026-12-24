import { describe as group, expect, it } from "vitest";
import { activityFilters, AREAS, type Change, describe, mainChange, sentence } from "./activity";
import { FEATURE_IDS, type FeatureId } from "./features";
import { reportsFor } from "./reports";
import { readReportRequest } from "./report-request";

const change = (c: Partial<Change>): Change => ({
  table: "patients",
  action: "create",
  count: 1,
  before: null,
  after: null,
  reason: null,
  record_id: null,
  patient_id: "p1",
  patient: "Kebeh Kamara",
  ...c,
});

group("the activity in words", () => {
  it("says what happened", () => {
    const say = (c: Partial<Change>) => sentence(change(c));
    expect(say({ after: { first_name: "Kebeh", last_name: "Kamara" } })).toBe(
      "registered Kebeh Kamara",
    );
    expect(
      say({
        table: "payments",
        after: { amount_minor: 4000, currency: "USD", method: "cash", status: "posted" },
      }),
    ).toBe("took US$40.00 cash from Kebeh Kamara");
    expect(
      say({
        table: "refunds",
        action: "update",
        before: { status: "waiting" },
        after: { status: "approved", amount_minor: 1500, currency: "USD" },
      }),
    ).toBe("approved a refund of US$15.00 for Kebeh Kamara");
    expect(
      say({ table: "encounters", action: "update", before: {}, after: { status: "closed" } }),
    ).toBe("closed the visit of Kebeh Kamara");
    expect(
      say({
        table: "features",
        action: "update",
        before: { id: "pharmacy", enabled: true },
        after: { id: "pharmacy", enabled: false },
      }),
    ).toBe("switched Pharmacy stock off");
    expect(say({ action: "view" })).toBe("opened the record of Kebeh Kamara");
  });

  it("never says what somebody has to pay for: it can be a test (CLN-01)", () => {
    const line = sentence(change({ table: "charges", after: { description: "HIV test" } }));
    expect(line).toBe("added something to pay for Kebeh Kamara");
    expect(
      describe({
        at: "2026-12-24T10:00:00Z",
        actor_id: "u",
        actor_name: "Test",
        changes: [
          change({
            table: "patients",
            action: "update",
            before: { allergy_notes: null, phone: "1" },
            after: { allergy_notes: "Latex", phone: "2" },
          }),
        ],
      }).details,
    ).toEqual([{ label: "Phone", from: "1", to: "2" }]);
  });

  it("names the step by its most telling change, and who took it", () => {
    const changes = [
      change({ table: "invoices", action: "update" }),
      change({ table: "charges" }),
      change({ table: "payments", after: { amount_minor: 100, currency: "USD" } }),
    ];
    expect(mainChange(changes)?.table).toBe("payments");
    const row = { at: "2026-12-24T10:00:00Z", actor_id: null, actor_name: null };
    const booking = change({ table: "bookings", after: { full_name: "Musu Dolo" } });
    expect(describe({ ...row, changes: [booking] })).toMatchObject({
      who: "A patient",
      what: "booked online: Musu Dolo",
    });
    expect(describe({ ...row, changes })).toMatchObject({ who: "The system" });
    expect(describe({ ...row, actor_id: "x", changes }).who).toBe("Someone who has left");
  });

  it("lists every table once, and ignores filters it does not know", () => {
    const tables = Object.values(AREAS).flatMap((a) => a.tables);
    expect(new Set(tables).size).toBe(tables.length);
    expect(
      activityFilters({ area: "vitals", person: "x", from: "2026-13-01", before: "soon" }),
    ).toEqual({});
    expect(activityFilters({ area: "views", from: "2026-12-01" })).toEqual({
      area: "views",
      from: "2026-12-01",
    });
  });
});

group("who sees which report", () => {
  const ALL = new Set(FEATURE_IDS);
  it("follows the role and the features", () => {
    expect(reportsFor(["admin"], ALL)).toHaveLength(9);
    expect(reportsFor(["admin"], new Set<FeatureId>())).toEqual([
      "cash",
      "services",
      "unpaid",
      "refunds",
      "visits",
      "doctors",
    ]);
    expect(reportsFor(["cashier"], ALL)).not.toContain("lab");
    expect(reportsFor(["lab"], ALL)).toEqual(["lab"]);
    expect(reportsFor(["pharmacist"], ALL)).toEqual(["medicines"]);
    for (const role of ["clinician", "nurse", "receptionist"])
      expect(reportsFor([role], ALL)).toEqual([]);
  });

  it("does not open a report of somebody else", () => {
    const today = "2026-12-24";
    expect(readReportRequest({ report: "cash" }, today, ["lab"])?.kind).toBe("lab");
    expect(readReportRequest({}, today, [])).toBeNull();
    expect(readReportRequest({}, today, ["cash", "visits"])?.period).toEqual({
      from: today,
      to: today,
    });
  });
});
