import { describe, expect, it } from "vitest";
import { isDocument, withoutDocuments } from "./worker";

const answer = (headers: Record<string, string>) => new Response("x", { headers });

describe("what a device may keep", () => {
  it("knows a document by its answer, not its address", () => {
    expect(isDocument(answer({ "Content-Type": "application/pdf" }))).toBe(true);
    expect(
      isDocument(
        answer({
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      ),
    ).toBe(true);
    expect(isDocument(answer({ "Content-Type": "text/csv; charset=utf-8" }))).toBe(true);
    expect(isDocument(answer({ "Content-Disposition": 'attachment; filename="a.txt"' }))).toBe(
      true,
    );
    expect(isDocument(answer({ "Content-Type": "text/html; charset=utf-8" }))).toBe(false);
    expect(isDocument(answer({ "Content-Type": "text/x-component" }))).toBe(false);
  });

  it("adds the rule to every strategy and refuses one it cannot limit", async () => {
    type Rule = { cacheWillUpdate: (o: { response: Response }) => Promise<Response | null> };
    const first: Rule[] = [];
    const second: Rule[] = [];
    withoutDocuments([{ handler: { plugins: first } }, { handler: { plugins: second } }]);
    expect(second).toHaveLength(1);
    const page = answer({ "Content-Type": "text/html" });
    expect(await first[0]?.cacheWillUpdate({ response: page })).toBe(page);
    expect(
      await first[0]?.cacheWillUpdate({ response: answer({ "Content-Type": "application/pdf" }) }),
    ).toBeNull();
    expect(() => withoutDocuments([{ handler: () => null }])).toThrow(/cannot be limited/);
  });
});
