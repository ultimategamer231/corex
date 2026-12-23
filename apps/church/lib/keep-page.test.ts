import { afterEach, describe, expect, it, vi } from "vitest";
import { hasPage, keepPage } from "./keep-page";

/** A small stand-in for the browser's caches, with the order in which things were kept. */
function device(answers: Record<string, () => Response>) {
  const kept: string[] = [];
  vi.stubGlobal("fetch", (path: string) => Promise.resolve(answers[path]?.() ?? Response.error()));
  const open = () => ({
    match: (path: string) => Promise.resolve(kept.includes(path) ? new Response("") : undefined),
    put: (path: string) => Promise.resolve(void kept.push(path)),
    add: (path: string) => {
      if (!answers[path]) return Promise.reject(new TypeError("Failed to fetch"));
      kept.push(path);
      return Promise.resolve();
    },
  });
  vi.stubGlobal("caches", { open: () => Promise.resolve(open()) });
  return kept;
}
const page = () => new Response('<script src="/_next/static/chunks/a1.js"></script>');

afterEach(() => vi.unstubAllGlobals());

describe("keepPage", () => {
  it("keeps the files first, so a kept page always opens", async () => {
    const kept = device({
      "/my/bible": page,
      "/_next/static/chunks/a1.js": () => new Response(""),
    });
    expect(await keepPage("my-pages", "/my/bible", true)).toBe(true);
    expect(kept).toEqual(["/_next/static/chunks/a1.js", "/my/bible"]);
    expect(await hasPage("my-pages", "/my/bible")).toBe(true);
  });

  it("keeps nothing when the internet stops before the last file", async () => {
    const kept = device({ "/my/bible": page });
    expect(await keepPage("my-pages", "/my/bible", true)).toBe(false);
    expect(kept).toEqual([]);
    expect(await hasPage("my-pages", "/my/bible")).toBe(false);
  });

  it("does not keep an error page", async () => {
    device({ "/my/card": () => new Response("", { status: 500 }) });
    expect(await keepPage("my-pages", "/my/card")).toBe(false);
  });
});
