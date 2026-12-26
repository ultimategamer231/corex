import "fake-indexeddb/auto";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { clearEverything, tellWorkReturned, writeDraft } from "./store";
import { useDraft } from "./use-draft";

vi.mock("./device", () => ({ isPhone: () => true }));
const check = (saved: unknown) => (typeof saved === "string" ? saved : "");

beforeEach(async () => {
  await clearEverything();
});

it("shows work that a backup brought back while the form was open (TOOL-21)", async () => {
  const { result } = renderHook(() => useDraft("business", check));
  await waitFor(() => expect(result.current.ready).toBe(true));
  await writeDraft("business", "Golden Thread");
  act(tellWorkReturned);
  await waitFor(() => expect(result.current.value).toBe("Golden Thread"));
  act(() => result.current.set((before) => `${before} Tailoring`));
  expect(result.current.value).toBe("Golden Thread Tailoring");
});

it("leaves an empty form alone when the backup had nothing for it", async () => {
  const { result } = renderHook(() => useDraft("cv", check));
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(tellWorkReturned);
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(result.current.value).toBe("");
});
