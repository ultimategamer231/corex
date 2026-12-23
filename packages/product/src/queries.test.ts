import { describe, expect, it, vi } from "vitest";
import { rows, selectAll, selectIn } from "./queries";

/** A table read the way the API answers: never more than 1,000 rows at a time. */
const table = (size: number) =>
  vi.fn((from: number, to: number) =>
    Promise.resolve({
      data: Array.from(
        { length: Math.max(0, Math.min(to + 1, size, from + 1000) - from) },
        (_, i) => from + i,
      ),
      error: null,
    }),
  );

describe("selectAll", () => {
  it.each([0, 1, 999, 1000, 1001, 2880])("returns every one of %i rows once", async (size) => {
    const all = await selectAll(table(size));
    expect(all).toHaveLength(size);
    expect(new Set(all).size).toBe(size);
  });

  it("stops at the first page that is not full", async () => {
    const page = table(1350);
    await selectAll(page);
    expect(page.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("throws when a later page fails, so a partial total is never shown", async () => {
    const page = (from: number) =>
      Promise.resolve(
        from === 0
          ? { data: Array.from({ length: 1000 }, (_, i) => i), error: null }
          : { data: null, error: { message: "timeout" } },
      );
    await expect(selectAll<number>(page)).rejects.toThrow("timeout");
  });
});

describe("selectIn", () => {
  it("reads repeated ids once, in groups", async () => {
    const read = vi.fn((group: string[]) => Promise.resolve({ data: group, error: null }));
    const ids = Array.from({ length: 310 }, (_, i) => `id-${i % 305}`);
    expect(await selectIn(ids, read)).toHaveLength(305);
    expect(read.mock.calls.map(([g]) => g.length)).toEqual([150, 150, 5]);
  });
});

it("rows throws the database's message", () => {
  expect(rows({ data: [1], error: null })).toEqual([1]);
  expect(() => rows({ data: null, error: { message: "no access" } })).toThrow("no access");
});
