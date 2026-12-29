import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isDocument, noSecondLoad, withoutDocuments } from "./worker";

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

  // Serwist shows /~offline only through rules made by its own copy. A second copy, from
  // another version of one of its packages, left a blank page instead (pnpm-workspace.yaml).
  it("is built with one copy of Serwist", () => {
    const lock = readFileSync(new URL("../../../../pnpm-lock.yaml", import.meta.url), "utf8");
    const copies = new Set(lock.match(/^ {2}serwist@[^\s:]+\([^\n]+(?=:$)/gm));
    expect([...copies]).toHaveLength(1);
  });

  it("does not load a page a second time that is never kept", async () => {
    const rule = noSecondLoad((pathname) => pathname !== "/queue");
    const asks = (type: string, path: string) =>
      rule.matcher({ event: { type }, url: new URL(path, "https://clinic.test") });
    expect(asks("message", "/bills")).toBe(true);
    expect(asks("message", "/queue")).toBe(false);
    // A person who opens the page always gets it from the server.
    expect(asks("fetch", "/bills")).toBe(false);
    expect((await rule.handler()).status).toBe(204);
  });
});
