import { describe, expect, it } from "vitest";
import { byUrgency, cardNumber, currentRequest, loadText, nowState } from "./front-desk";

const request = (answer: string, asked_at: string) => ({
  id: asked_at,
  doctor_id: "d",
  answer,
  note: null,
  asked_at,
});

describe("the front desk", () => {
  it("finds the doctor who has the patient, or the last no", () => {
    const no = request("declined", "2026-12-24T09:00:00Z");
    const yes = request("accepted", "2026-12-24T09:05:00Z");
    expect(currentRequest([no, yes])).toEqual({ open: yes, declined: null });
    expect(currentRequest([no])).toEqual({ open: null, declined: no });
    expect(currentRequest([no, request("moved", "2026-12-24T09:09:00Z")]).declined).toBeNull();
    expect(currentRequest([])).toEqual({ open: null, declined: null });
  });

  it("says where the patient is", () => {
    const entry = { status: "waiting", encounter_id: null, vitals_at: null };
    const fee = { text: "$15.00", billed: false };
    expect(nowState(entry).label).toBe("Waiting");
    expect(nowState(entry, fee).label).toBe("Pay first");
    expect(nowState({ ...entry, vitals_at: "2026" }).label).toBe("Seen by nurse");
    expect(nowState({ ...entry, status: "with_nurse" }, fee).label).toBe("With nurse");
    expect(nowState({ ...entry, encounter_id: "x" }).label).toBe("With doctor");
  });

  it("says how long a doctor's patients wait", () => {
    const load = { id: "d", name: "Dr. A", waiting: 0, inVisit: 0, minutes: 0 };
    expect(loadText(load)).toBe("Free now");
    expect(loadText({ ...load, inVisit: 1, minutes: 10 })).toBe("In a visit, about 10 minutes");
    expect(loadText({ ...load, waiting: 4, minutes: 60 })).toBe("4 waiting, about 1 hour");
    expect(loadText({ ...load, waiting: 6, minutes: 95 })).toBe(
      "6 waiting, about 1 hour 35 minutes",
    );
  });

  it("puts emergencies first", () => {
    const list = [
      { id: 1, arrived_at: "09:00", emergency_at: null },
      { id: 2, arrived_at: "09:10", emergency_at: "09:12" },
      { id: 3, arrived_at: "08:50", emergency_at: null },
    ];
    expect(byUrgency(list).map((e) => e.id)).toEqual([2, 3, 1]);
  });

  it("reads only patient numbers from a card", () => {
    expect(cardNumber(" PT-2026-00318 ")).toBe("PT-2026-00318");
    for (const text of ["https://example.com", "CCC-0214", "PT-2026-1; drop", ""])
      expect(cardNumber(text)).toBeNull();
  });
});
