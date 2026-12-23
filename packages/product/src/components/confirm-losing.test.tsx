import { afterEach, expect, it, vi } from "vitest";
import { confirmLosing } from "./confirm-losing";

afterEach(() => vi.restoreAllMocks());

it("asks only when records on this device have not been sent", () => {
  const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
  expect(confirmLosing(0, "Changing roles")).toBe(true);
  expect(ask).not.toHaveBeenCalled();
  expect(confirmLosing(1, "Changing roles")).toBe(false);
  expect(ask).toHaveBeenLastCalledWith(
    "1 record has not reached the server yet. Changing roles deletes it from this device. Continue?",
  );
  ask.mockReturnValue(true);
  expect(confirmLosing(2, "Signing out")).toBe(true);
});
