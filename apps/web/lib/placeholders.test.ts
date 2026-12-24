import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openPlaceholders, refuseUnfinishedRelease } from "./placeholders";

function content(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), "corex-content-"));
  mkdirSync(join(directory, "hub"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(directory, name), text);
  return directory;
}

describe("unfinished text", () => {
  const unfinished = content({
    "a.ts": 'const author = "[AUTHOR NAME]"; const again = "[AUTHOR NAME]";',
    "hub/b.mdx": "We answer within [REPLY TIME].",
    "hub/draft.mdx": "---\ntitle: x\ndraft: true\nyear: 1\n---\n[CLIENT]",
    "c.ts": 'const list: string[] = ["A", "B"]; const s = list[0]; const link = "[text](/x)";',
  });
  const finished = content({ "a.ts": 'const author = "Mary K.";' });

  it("finds each one once and leaves out drafts and code", () => {
    expect(openPlaceholders(unfinished)).toEqual([
      "a.ts: [AUTHOR NAME]",
      "hub/b.mdx: [REPLY TIME]",
    ]);
  });

  it("stops only the build of the live website", () => {
    expect(() => refuseUnfinishedRelease(unfinished, { VERCEL_ENV: "production" })).toThrow(
      "content/hub/b.mdx: [REPLY TIME]",
    );
    expect(() => refuseUnfinishedRelease(unfinished, { VERCEL_ENV: "preview" })).not.toThrow();
    expect(() => refuseUnfinishedRelease(unfinished, {})).not.toThrow();
    expect(() => refuseUnfinishedRelease(finished, { VERCEL_ENV: "production" })).not.toThrow();
  });
});
