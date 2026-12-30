import { describe, expect, it } from "vitest";
import { openedAt, pageHref, readPage } from "./read-page";

const table = (n: number) => (from: number, to: number) =>
  Promise.resolve(
    from > 0 && from >= n
      ? { data: null, count: null, error: { message: "out of range", code: "PGRST103" } }
      : {
          data: Array.from({ length: n }, (_, i) => i).slice(from, to + 1),
          count: n,
          error: null,
        },
  );

describe("one page of a list (FIN-94)", () => {
  it.each([
    [10, 1, 10],
    [11, 2, 1],
    [1001, 101, 1],
  ])("of %i rows, page %i has %i", async (n, page, count) => {
    const read = await readPage(page, table(n));
    expect(read).toMatchObject({ total: n, page });
    expect(read.list).toHaveLength(count);
  });

  it("goes back to the first page when the asked one is gone", async () => {
    expect(await readPage(9, table(11))).toMatchObject({ page: 1, total: 11 });
    expect(await readPage(2, table(0))).toEqual({ list: [], total: 0, page: 1 });
  });

  it("does not hide other errors", async () => {
    await expect(
      readPage(2, () => Promise.resolve({ data: null, count: null, error: { message: "down" } })),
    ).rejects.toThrow("down");
  });

  it("keeps the choices above the list in the address", () => {
    const href = pageHref("/invoices", { status: "paid", from: undefined });
    expect(href(1)).toBe("/invoices?status=paid");
    expect(href(3)).toBe("/invoices?status=paid&page=3");
    expect(pageHref("/accounts", {})(1)).toBe("/accounts");
    expect(pageHref("/x", { page: "2" }, { name: "lines" })(4)).toBe("/x?page=2&lines=4");
  });

  it("keeps the moment the list was opened on every page but the first", () => {
    const now = new Date("2026-12-30T10:00:00Z");
    const at = openedAt(undefined, now);
    expect(pageHref("/journal", {}, { at })(2)).toBe(
      "/journal?page=2&at=2026-12-30T10%3A00%3A00.000Z",
    );
    expect(pageHref("/journal", {}, { at })(1)).toBe("/journal");
    expect(openedAt("2026-12-30T09:00:00.000Z", now)).toBe("2026-12-30T09:00:00.000Z");
    for (const odd of ["2099-01-01", "yesterday", ["a", "b"]]) expect(openedAt(odd, now)).toBe(at);
  });
});
