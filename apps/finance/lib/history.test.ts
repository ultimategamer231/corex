import { describe, expect, it } from "vitest";
import { type HistoryRow, tell } from "./history";
import { showFor } from "./show";

const show = showFor("LR");
const id = "11111111-1111-4111-8111-111111111111";
const row = (r: Partial<HistoryRow> & Pick<HistoryRow, "table_name">) =>
  tell(
    { action: "update", record_id: id, before: null, after: null, reason: null, ...r },
    show,
    "USD",
  );

describe("the history in words", () => {
  it("says what a new record is, and where it is", () => {
    const told = row({
      action: "create",
      table_name: "sales_invoices",
      after: { number: 12, prefix: "INV-", status: "issued" },
    });
    expect(told).toMatchObject({
      step: "Added",
      what: "Invoice INV-000012",
      href: `/invoices/${id}`,
      changes: [],
    });
  });

  it("leads from another project on a document to that document", () => {
    expect(
      row({
        action: "create",
        table_name: "place_changes",
        after: { kind: "bill", document_id: id, was: [] },
      }),
    ).toMatchObject({ step: "Changed", href: `/bills/${id}` });
  });

  it("names what was changed, before and after, in the way of the country", () => {
    const { changes, step } = row({
      table_name: "items",
      before: { name: "Rice", currency: "USD", price_minor: 1000, code: null },
      after: { name: "Rice", currency: "USD", price_minor: 1250, code: "R" },
    });
    expect(step).toBe("Changed");
    expect(changes).toEqual([{ label: "Price", from: "US$10.00", to: "US$12.50" }]);
  });

  it.each([
    ["memberships", { status: "active" }, { status: "suspended" }, "Stopped", true],
    ["memberships", { status: "suspended" }, { status: "active" }, "Let in again", false],
    ["bills", { status: "draft" }, { status: "booked" }, "Booked", false],
    ["quotes", { status: "sent" }, { status: "declined" }, "Declined", true],
    ["hours", { state: "waiting" }, { state: "approved" }, "Approved", false],
    ["hours", { state: "waiting" }, { state: "sent_back" }, "Sent back", false],
    ["projects", { state: "open" }, { state: "done" }, "Finished", false],
    ["projects", { state: "done" }, { state: "open" }, "Opened again", false],
    [
      "months",
      { state: "open", month: "2026-10-01" },
      { state: "closed", month: "2026-10-01" },
      "Closed",
      false,
    ],
    [
      "months",
      { state: "closed", month: "2026-10-01" },
      { state: "open", month: "2026-10-01" },
      "Opened again",
      false,
    ],
  ])("%s from %o to %o is one word", (table_name, before, after, step, wrong) => {
    expect(row({ table_name, before, after })).toMatchObject({ step, wrong });
  });

  it("keeps the reason of what was cancelled, and links to nothing that was removed", () => {
    expect(
      row({
        action: "void",
        table_name: "money_entries",
        reason: "Twice",
        after: { kind: "out", amount_minor: 500, currency: "USD" },
      }),
    ).toMatchObject({
      step: "Cancelled",
      wrong: true,
      reason: "Twice",
      what: "Money out, US$5.00",
    });
    expect(
      row({ action: "delete", table_name: "items", before: { name: "Rice" } }).href,
    ).toBeNull();
  });

  it("never fails on a table or a record it does not know", () => {
    expect(row({ table_name: "new_table", before: [], after: "x" }).what).toBe("new_table");
    expect(row({ action: "login", table_name: "memberships" }).step).toBe("Signed in");
  });
});
