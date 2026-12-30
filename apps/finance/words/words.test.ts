// Every word a person reads is in `words/` (FIN-93), so one place decides how this app talks
// and another language can be added. This reads the code of all pages and looks for texts.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const APP = join(__dirname, "..");

/**
 * Pages from before the new look. Each block moves the texts of the pages it rebuilds and
 * takes them off this list; it is empty when the first release is handed over.
 */
const STILL_TO_MOVE = [
  // F4
  "app/(app)/transactions",
  "app/(app)/accounts",
  "app/(app)/counterparties",
  "components/pending.tsx",
  "components/rate-field.tsx",
  // F5
  "app/(app)/invoices",
  // F8
  "app/(app)/reports",
  "app/(app)/settings",
  "app/(app)/payroll",
  "components/charts.tsx",
  "app/(app)/error.tsx",
  "app/(app)/not-found.tsx",
  "app/(app)/search-actions.ts",
];

const READ_ATTRIBUTES =
  /^(label|title|description|placeholder|hint|alt|aria-label|triggerLabel|confirmLabel|pendingLabel|text)$/;

const files = (dir: string): string[] =>
  readdirSync(join(APP, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return files(path);
    return /\.tsx$/.test(path) && !path.includes(".test.") ? [path] : [];
  });

/** Texts in the code of a file: words between tags and in the attributes people read. */
export function textsIn(source: string): string[] {
  const file = ts.createSourceFile(
    "x.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const add = (text: string) => {
    if (/\p{L}{2}/u.test(text)) found.push(text.trim().replace(/\s+/g, " "));
  };
  const strings = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) add(node.text);
    else if (ts.isTemplateExpression(node))
      add([node.head, ...node.templateSpans.map((s) => s.literal)].map((p) => p.text).join(" "));
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(strings);
    else if (ts.isBinaryExpression(node)) [node.left, node.right].forEach(strings);
    else if (ts.isParenthesizedExpression(node)) strings(node.expression);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) add(node.text);
    if (
      ts.isJsxExpression(node) &&
      node.expression &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    )
      strings(node.expression);
    if (ts.isJsxAttribute(node) && node.initializer && READ_ATTRIBUTES.test(node.name.getText()))
      strings(
        ts.isJsxExpression(node.initializer)
          ? (node.initializer.expression ?? node)
          : node.initializer,
      );
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("the words of the app", () => {
  it("are all in words/, but for the pages that still move", () => {
    const rest = [...files("app"), ...files("components")].filter(
      (path) => !STILL_TO_MOVE.some((old) => path.startsWith(old)),
    );
    expect(rest.length).toBeGreaterThan(20);
    const texts = rest.flatMap((path) =>
      textsIn(readFileSync(join(APP, path), "utf8")).map(
        (text) => `${relative(".", path)}: ${text}`,
      ),
    );
    expect(texts).toEqual([]);
  });

  it("finds a text wherever it stands", () => {
    expect(
      textsIn(
        "<><p>Hello</p><b>{late ? 'Late' : W.ok}</b><i title={`No. ${n}`} label='Name' id='x' className='flex' />{' '}</>",
      ),
    ).toEqual(["Hello", "Late", "No.", "Name"]);
  });
});
