import { readFileSync } from "node:fs";
import { join } from "node:path";
import { codeTools } from "@/content/hub/tools";
import { type GuideCopy, guides } from "@/content/hub/guides";
import type { HubTool } from "./types";

export type Guide = { tool: HubTool; copy: GuideCopy; body: string };

/** The guide at an address, with its text (content/hub/guides/<slug>.mdx). */
export function guideBySlug(slug: string): Guide | undefined {
  const tool = codeTools.find((t) => t.slug === slug && t.type === "guide");
  const copy = tool && guides[tool.slug];
  if (!copy) return undefined;
  const file = join(process.cwd(), "content", "hub", "guides", `${tool.slug}.mdx`);
  return { tool, copy, body: readFileSync(file, "utf8") };
}

/** "Give each currency its own columns" is at #give-each-currency-its-own-columns. */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The guide's headings, for its list of contents. */
export function headings(body: string): { id: string; text: string }[] {
  return [...body.matchAll(/^## (.+)$/gm)].map(([, text = ""]) => ({ id: headingId(text), text }));
}

/** The cells of a Markdown table. The line of dashes under the heading is left out. */
export function tableRows(source: string): string[][] {
  return source
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((text) => text.trim()),
    )
    .filter((row) => !row.every((text) => /^:?-+:?$/.test(text)));
}
