// The Playwright projects of one part of the end-to-end tests, as arguments for
// `playwright test`. GitHub runs the parts side by side (.github/workflows/e2e.yml).
// A project that no part names belongs to "rest", so a new app is never left out.
import { readFileSync } from "node:fs";

const PARTS = {
  care: /^(clinic|loyalty)(-|$)/,
  finance: /^finance(-|$)/,
  church: /^church(-|$)/,
  hotel: /^hotel(-|$)/,
  tools: /^tools(-|$)/,
};

const part = process.argv[2] ?? "";
const config = readFileSync(new URL("../playwright.config.ts", import.meta.url), "utf8");
const names = [...config.matchAll(/\bname: "([\w-]+)"/g)]
  .map((match) => match[1] ?? "")
  .filter((name) => !name.endsWith("-setup"));
const patterns = Object.values(PARTS);
const chosen =
  part === "rest"
    ? names.filter((name) => !patterns.some((pattern) => pattern.test(name)))
    : names.filter((name) => PARTS[/** @type {keyof typeof PARTS} */ (part)]?.test(name));

if (chosen.length === 0) {
  process.stderr.write(`No tests in part "${part}". Use rest, ${Object.keys(PARTS).join(", ")}.\n`);
  process.exit(1);
}
process.stdout.write(chosen.map((name) => `--project=${name}`).join(" "));
