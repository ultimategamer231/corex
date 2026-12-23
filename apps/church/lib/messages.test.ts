import { describe, expect, it } from "vitest";
import {
  type DueRow,
  KIND,
  messageFor,
  peopleOn,
  reasonFor,
  TEXT_KINDS,
  unknownIn,
  withStopLink,
} from "./messages";

const row: DueRow = {
  person: "member",
  person_id: "1",
  branch_id: "b",
  ref_id: null,
  name: "Martha Gaye",
  phone: "+231770001122",
  on_date: "2026-11-01",
  label: null,
  left_minor: null,
  currency: null,
  stop_token: "token",
};
const church = "Corex Community Church";

describe("messages", () => {
  it("writes standard texts that leave no word open", () => {
    const event = { event_date: "2026-12-31", starts_at: "21:00:00", place: "Main hall" };
    for (const kind of TEXT_KINDS) {
      expect(unknownIn(kind, KIND[kind].text)).toBeNull();
      const text = messageFor(
        { ...row, label: "Watch Night", left_minor: 5000, currency: "USD" },
        { text: KIND[kind].text, church, event },
      );
      expect(text).toContain("Martha");
      expect(text).not.toMatch(/[[\]]|Gaye/);
    }
    expect(
      messageFor({ ...row, label: "Watch Night" }, { text: KIND.event.text, church, event }),
    ).toContain("Watch Night: Thursday 31 December, 9:00 pm, Main hall");
  });

  it("finds a word that belongs to another message", () => {
    expect(unknownIn("birthday", "Dear [name], [left] is left")).toBe("[left]");
    expect(unknownIn("broadcast", "Dear [name] of [church]")).toBeNull();
  });

  it("says why somebody is on the list", () => {
    expect(reasonFor("away", row, "2026-12-23")).toBe("Last seen 1 Nov");
    expect(reasonFor("away", { ...row, on_date: null }, "2026-12-23")).toBe("Not seen yet");
    expect(reasonFor("birthday", { ...row, on_date: "2026-12-23" }, "2026-12-23")).toBe(
      "Birthday today",
    );
    expect(reasonFor("pledge", { ...row, left_minor: 5000, currency: "USD" }, "")).toMatch(
      /50\.00 left$/,
    );
  });

  it("CHU-17 gives a text message its own way to stop", () => {
    expect(withStopLink("Hello", "https://church.example", "abc")).toBe(
      "Hello\nNo more messages: https://church.example/stop/abc",
    );
  });

  it("adds up a list over branches", () => {
    const list = (branch_id: string, people: number, ref_id: string | null = null) => ({
      kind: ref_id ? "event" : "away",
      ref_id,
      branch_id,
      name: null,
      on_date: null,
      people,
    });
    const lists = [list("a", 3), list("b", 4), list("a", 9, "e")];
    expect([peopleOn(lists, "away"), peopleOn(lists, "event", "e")]).toEqual([7, 9]);
  });
});
