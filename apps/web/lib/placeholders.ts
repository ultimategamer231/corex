import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Words the owner still has to give, for example [AUTHOR NAME]. */
const PLACEHOLDER = /\[[A-Z][A-Z0-9 ]*\]/g;

/** Every open placeholder in the website's text, as "file: [PLACEHOLDER]". Drafts do not count. */
export function openPlaceholders(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|mdx)$/.test(file))
    .sort()
    .flatMap((file) => {
      const text = readFileSync(join(directory, file), "utf8");
      if (/^---\n[\s\S]*?\ndraft: true\n[\s\S]*?---/.test(text)) return [];
      return [...new Set(text.match(PLACEHOLDER))].map((found) => `${file}: ${found}`);
    });
}

/**
 * Stops the build of the live website while a text is unfinished. Vercel then keeps the
 * last version online. Previews, tests and local builds go on.
 */
export function refuseUnfinishedRelease(
  directory: string,
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.VERCEL_ENV !== "production") return;
  const open = openPlaceholders(directory);
  if (open.length === 0) return;
  throw new Error(
    `The website is not released: these texts are unfinished.\n${open.map((line) => `- content/${line}`).join("\n")}`,
  );
}
