import { describe, expect, it } from "vitest";
import { ActionError, dbMessage, fieldErrorsOf, found, must } from "./errors";

describe("database messages", () => {
  it("hides technical text and keeps our own rule messages", () => {
    expect(dbMessage({ message: "new row violates row-level security policy" })).toBe(
      "You do not have permission to do this.",
    );
    expect(dbMessage({ message: "permission denied for table x", code: "42501" })).toBe(
      "You do not have permission to do this.",
    );
    expect(dbMessage({ message: "Only the Registrar can admit students", code: "42501" })).toBe(
      "Only the Registrar can admit students",
    );
    expect(dbMessage({ message: "duplicate key value", code: "23505" })).toBe(
      "This already exists.",
    );
    expect(dbMessage({ message: "This class is full", code: "23514" })).toBe("This class is full");
  });

  it("must and found throw an error the form can show", () => {
    expect(must({ data: 5, error: null })).toBe(5);
    expect(() => must({ data: null, error: { message: "This class is full" } })).toThrow(
      ActionError,
    );
    expect(() => found({ data: null, error: null }, "Choose an account.")).toThrow(
      "Choose an account.",
    );
  });

  it("keeps the first message per field", () => {
    expect(
      fieldErrorsOf([
        { path: ["name"], message: "Enter a name" },
        { path: ["name"], message: "Too short" },
        { path: [], message: "The sheet is incomplete" },
      ]),
    ).toEqual({ name: "Enter a name", form: "The sheet is incomplete" });
  });
});
