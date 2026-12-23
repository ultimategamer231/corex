import { describe, expect, it } from "vitest";
import { fillText, unknownWord } from "./message-text";

describe("message texts", () => {
  it("fills in the words, in any case, and leaves others alone", () => {
    expect(fillText("Hello [Name], [ visit ] [x]", { name: "Grace", visit: "service" })).toBe(
      "Hello Grace, service [x]",
    );
  });

  it("never fills in a name that contains brackets a second time, or an object's own keys", () => {
    expect(fillText("[name] [constructor]", { name: "[code]", code: "secret" })).toBe(
      "[code] [constructor]",
    );
  });

  it("finds a word nobody fills in", () => {
    expect(unknownWord("[name] and [nmae]", ["name"])).toBe("[nmae]");
    expect(unknownWord("[NAME]", ["name"])).toBeNull();
  });
});
