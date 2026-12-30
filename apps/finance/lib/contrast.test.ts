// @vitest-environment node
import { readFileSync } from "node:fs";
import { contrastRatio } from "@corex/ui/lib/contrast";
import { describe, expect, it } from "vitest";

// The shared colors, with this product's own on top.
const read = (path: string) =>
  [
    ...readFileSync(new URL(path, import.meta.url), "utf8").matchAll(
      /--color-([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi,
    ),
  ].map((m) => [m[1], m[2]] as const);
const tokens = new Map([
  ...read("../../../packages/ui/src/styles/theme.css"),
  ...read("../app/globals.css"),
]);
const token = (name: string) => {
  const value = tokens.get(name);
  if (!value) throw new Error(`Missing color --color-${name}`);
  return value;
};

// Words must reach 4.5:1 (WCAG 1.4.3).
const text: [string, string][] = [
  ["ink", "background"],
  ["ink", "surface"],
  ["ink", "tint"],
  ["ink", "menu"],
  ["ink-soft", "background"],
  ["ink-soft", "surface"],
  ["ink-soft", "surface-muted"],
  ["ink-soft", "menu-switch"],
  ["muted", "background"],
  ["muted", "surface"],
  ["muted", "tint"],
  ["muted", "surface-muted"],
  ["muted", "menu"],
  ["primary", "background"],
  ["primary", "surface"],
  ["primary", "tint"],
  ["primary", "menu-count"],
  ["primary", "surface-muted"],
  ["primary-dark", "tint"],
  ["primary-dark", "background"],
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-dark"],
  ["primary-foreground", "sheet-panel"],
  ["accent-foreground", "accent"],
  ["accent-foreground", "accent-hover"],
  ["on-dark", "primary"],
  ["on-dark", "primary-dark"],
  ["on-dark", "sheet-panel"],
  ["on-dark-muted", "primary-dark"],
  ["on-dark-muted", "primary-darker"],
  ["menu-text", "menu"],
  ["warning", "warning-subtle"],
  ["notice", "notice-subtle"],
  ["info", "info-subtle"],
  ["danger", "background"],
  ["danger", "surface"],
  ["danger", "danger-subtle"],
  ["danger-foreground", "danger"],
];

// Edges of controls, focus rings and the marks of a chart must reach 3:1 (WCAG 1.4.11).
const marks: [string, string][] = [
  ["border-strong", "background"],
  ["border-strong", "surface"],
  ["ring", "background"],
  ["ring", "surface"],
  ["ring", "tint"],
  ["ring", "menu"],
  ["ring", "warning-subtle"],
  ["ring", "danger-subtle"],
  ["ring-on-dark", "primary"],
  ["ring-on-dark", "primary-dark"],
  ["data-1", "background"],
  ["data-2", "background"],
  ["sheet-line", "primary"],
];

describe("the colors of this product", () => {
  it.each(text)("words: %s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(marks)("marks: %s on %s is at least 3:1", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
});
