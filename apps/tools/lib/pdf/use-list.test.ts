import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useList } from "./use-list";

it("starts every change from the newest list and goes back step by step", () => {
  const { result } = renderHook(() => useList<string>());
  act(() => result.current.change("2 added", () => ["a", "b"]));
  expect(result.current.undo).toBeNull();
  // Work that took a while still holds the function from before.
  const { change } = result.current;
  act(() => {
    change("a is deleted", (now) => now.filter((one) => one !== "a"));
    change(
      (now) => `added to ${now.join()}`,
      (now) => [...now, "c"],
    );
  });
  expect(result.current.items).toEqual(["b", "c"]);
  expect(result.current.undo?.words).toBe("added to b");
  act(() => result.current.change("nothing", (now) => now));
  act(() => result.current.undo?.back());
  expect(result.current.items).toEqual(["b"]);
  act(() => result.current.undo?.back());
  expect(result.current.items).toEqual(["a", "b"]);
  expect(result.current.undo).toBeNull();
});
