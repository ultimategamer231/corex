import { describe, expect, it } from "vitest";
import {
  type ChartLine,
  doseState,
  everyText,
  linesToShow,
  nextToDo,
  parseTimes,
  timesText,
  usualTimes,
  type WardDue,
  whenText,
} from "./ward-care";

const now = new Date("2026-12-24T14:00:00Z");
const line = (due: string | null, given: boolean | null = null): ChartLine => ({
  item_id: "a",
  due_at: due,
  dose_id: null,
  given,
  reason: null,
  ticked_at: due,
  ticked_by_name: null,
  correction_reason: null,
});

describe("the medicine chart", () => {
  it("knows what is due, and what may be ticked an hour early", () => {
    expect(doseState(line("2026-12-24T14:00:00Z"), now)).toBe("due");
    expect(doseState(line("2026-12-24T15:00:00Z"), now)).toBe("soon");
    expect(doseState(line("2026-12-24T15:01:00Z"), now)).toBe("later");
    expect(doseState(line("2026-12-24T08:00:00Z", true), now)).toBe("given");
    expect(doseState(line("2026-12-24T08:00:00Z", false), now)).toBe("not_given");
  });

  it("shows today and whatever was forgotten before", () => {
    const shown = linesToShow(
      [
        line("2026-12-22T08:00:00Z"),
        line("2026-12-23T08:00:00Z", true),
        line("2026-12-24T08:00:00Z", true),
        line("2026-12-24T20:00:00Z"),
        line("2026-12-25T08:00:00Z"),
      ],
      "2026-12-24",
      "Africa/Monrovia",
      now,
    );
    expect(shown.map((l) => l.due_at?.slice(8, 13))).toEqual(["22T08", "24T08", "24T20"]);
  });

  it("says when", () => {
    const text = (at: string) => whenText(at, "2026-12-24", "Africa/Monrovia");
    expect(text("2026-12-24T08:00:00Z")).toBe("08:00");
    expect(text("2026-12-23T20:00:00Z")).toBe("yesterday 20:00");
    expect(text("2026-12-25T06:00:00Z")).toBe("tomorrow 06:00");
    expect(text("2026-12-20T20:00:00Z")).toBe("20 Dec 20:00");
  });
});

describe("times", () => {
  it("reads what a nurse types", () => {
    expect(parseTimes("20:00, 8, 14:30 8:00")).toEqual(["08:00", "14:30", "20:00"]);
    expect(parseTimes("  ")).toEqual([]);
    for (const wrong of ["24:00", "8:75", "morning", "8.30"]) expect(parseTimes(wrong)).toBeNull();
    expect(timesText(["08:00:00", "20:00:00"])).toBe("08:00, 20:00");
  });

  it("starts from the usual times, and from none when only needed", () => {
    expect(usualTimes("Morning and evening")).toBe("08:00, 20:00");
    expect(usualTimes("Only when needed")).toBe("");
    expect(everyText(1)).toBe("Every hour");
    expect(everyText(6)).toBe("Every 6 hours");
    expect(everyText(null)).toBe("No fixed times");
  });
});

describe("next to do", () => {
  const due = (d: Partial<WardDue>): WardDue => ({
    admission_id: "a",
    doses_due: 0,
    first_due_at: null as unknown as string,
    next_dose_at: null as unknown as string,
    no_times: 0,
    vitals_due_at: "2026-12-24T18:00:00Z",
    handover: false,
    orders_open: 0,
    ...d,
  });
  it("puts medicine first, then vital signs", () => {
    expect(nextToDo(due({}), now)).toBeNull();
    expect(nextToDo(due({ handover: true }), now)?.text).toBe("Read the hand-over");
    expect(nextToDo(due({ no_times: 1, handover: true }), now)?.text).toBe("Choose times");
    expect(nextToDo(due({ vitals_due_at: "2026-12-24T12:00:00Z", no_times: 1 }), now)?.text).toBe(
      "Check vital signs",
    );
    expect(nextToDo(due({ doses_due: 2, vitals_due_at: "2026-12-24T12:00:00Z" }), now)?.text).toBe(
      "2 medicines due",
    );
  });
});
