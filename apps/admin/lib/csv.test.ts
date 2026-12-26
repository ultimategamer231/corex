import { describe, expect, it, vi } from "vitest";
import { exportRows } from "./csv";

const people = Array.from({ length: 2500 }, (_, n) => n);
/** Like the database: never more than 1,000 rows, and no word about it. */
const page = ({ offset, limit }: { offset: number; limit: number }) =>
  Promise.resolve({ rows: people.slice(offset, offset + Math.min(limit, 1000)) });

describe("the rows of an export", () => {
  it("has more rows than the database gives at once", async () => {
    expect(await exportRows(5000, page)).toEqual(people);
  });

  it("stops at the largest export, and asks for nothing after the last row", async () => {
    expect(await exportRows(1200, page)).toHaveLength(1200);
    const asked = vi.fn(() => Promise.resolve({ rows: [1] }));
    expect(await exportRows(5000, asked)).toEqual([1]);
    expect(asked).toHaveBeenCalledOnce();
  });
});
