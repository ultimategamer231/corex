import { describe, expect, it } from "vitest";
import { parsePeopleFilters, peopleCsv, peopleQuery, stopLink, type ToolPerson } from "./tools";
import { allPeople } from "./tools-data";
import type { AdminDb } from "./supabase";

const person = (part: Partial<ToolPerson> = {}): ToolPerson => ({
  id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  name: "Mary Doe",
  email: "mary.doe@example.com",
  news: true,
  news_at: "2026-12-20T09:00:00Z",
  stop_code: "11111111-2222-4333-8444-555555555555",
  first_tool: "invoices",
  created_at: "2026-12-19T09:00:00Z",
  last_seen_at: "2026-12-24T09:00:00Z",
  ...part,
});

describe("the list of Corex Tools accounts", () => {
  it("gives a stop link only for people who said yes (ACC-08)", () => {
    const [, yes, no] = peopleCsv([person(), person({ news: false })]).split("\r\n");
    expect(yes).toBe(
      "Mary Doe,mary.doe@example.com,Yes,2026-12-20,2026-12-19,2026-12-24,Invoices,https://tools.corexlr.com/stop#11111111-2222-4333-8444-555555555555",
    );
    expect(no).toMatch(/,No,.*,Invoices,$/);
    expect(stopLink("x", "https://example.org")).toBe("https://tools.example.org/stop#x");
  });

  it("never lets a name run as a formula in a spreadsheet", () => {
    const csv = peopleCsv([person({ name: '=HYPERLINK("https://example.com")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""https://example.com"")"`);
  });

  it("ignores filters that nobody can choose", () => {
    expect(parsePeopleFilters({ news: "maybe", tool: "x", page: "0", q: " Mary " })).toEqual({
      q: "Mary",
    });
    expect(peopleQuery({ news: "yes", page: 3 }, { page: undefined })).toBe("?news=yes");
  });

  it("exports more people than the database gives at once", async () => {
    const people = Array.from({ length: 2500 }, (_, n) =>
      person({ id: String(n).padStart(8, "0"), created_at: new Date(n * 1000).toISOString() }),
    );
    let after = "";
    const query = {
      select: () => query,
      gt: (_: string, id: string) => {
        after = id.startsWith("00000000-") ? "" : id;
        return query;
      },
      order: () => query,
      limit: (most: number) =>
        Promise.resolve({
          data: people.filter(({ id }) => id > after).slice(0, Math.min(most, 1000)),
          error: null,
        }),
    };
    const all = await allPeople({ from: () => query } as unknown as AdminDb, {});
    expect(all).toHaveLength(2500);
    expect(new Set(all.map(({ id }) => id)).size).toBe(2500);
    expect(all[0]?.id).toBe("00002499");
  });
});
