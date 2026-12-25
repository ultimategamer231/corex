import { describe, expect, it } from "vitest";
import { KIND, KINDS, longDay, messageText, roomIn, roomWords, unknownIn } from "./messages";

describe("the standard texts (HOT-19)", () => {
  it("use only words that can be filled in, and never a room or an ID number", () => {
    for (const kind of KINDS) {
      expect(unknownIn(kind, KIND[kind].text), kind).toBeNull();
      expect(KIND[kind].text.length).toBeLessThanOrEqual(600);
      for (const word of KIND[kind].words)
        expect(word, kind).not.toMatch(/room number|^room$|\bid\b|passport|guests/);
    }
  });

  it("are filled in for one guest", () => {
    expect(
      messageText("thanks", null, { name: "Kebbeh Varnie", hotel: "Sample Guesthouse" }),
    ).toMatch(/^Hello Kebbeh Varnie, thank you for staying at Sample Guesthouse\./);
    expect(messageText("thanks", "Bye [Name]", { name: "Kebbeh" })).toBe("Bye Kebbeh");
    expect(unknownIn("thanks", "Your room [room]")).toBe("[room]");
  });
});

describe("a room number in a message", () => {
  const rooms = ["101", "12", "A-3"];
  it("is found however it is written", () => {
    for (const text of [
      "room 101",
      "Your ROOM  101.",
      "Room no. 101",
      "room number 12",
      "room A-3!",
    ])
      expect(roomIn(text, rooms), text).not.toBeNull();
  });
  it("is not confused with money, nights or other numbers", () => {
    for (const text of ["1 room (Standard)", "US$101.00", "room 1011", "rooms for 12 nights"])
      expect(roomIn(text, rooms), text).toBeNull();
  });
});

it("writes days and rooms in words", () => {
  expect(longDay("2027-01-16")).toBe("Saturday 16 January");
  expect(roomWords(1, "Standard")).toBe("1 room (Standard)");
  expect(roomWords(2, "Deluxe, Family")).toBe("2 rooms (Deluxe, Family)");
});
