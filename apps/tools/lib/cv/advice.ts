// What a friend would say after reading the CV: what is missing, what is too long, what may
// be a slip. Only the name is a must; everything here is a tip and stops nobody.
import { type Cv, hasText, isEmptyEntry, isHidden, linesOf } from "./draft";

export type Tip = {
  /** The box it is about, to go there. */
  box: string;
  text: string;
  /** "long" can be said while the person types; the others only when they come back. */
  kind: "missing" | "long" | "check" | "gap";
};

const LONG_SUMMARY = 450;
const LONG_LINE = 170;
const MANY_LINES = 7;
/** A year with nothing in it is worth a word, a few months are not. */
const GAP = 12;

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** First and last month that a typed time can mean, counted from the year 0. */
export type Span = [first: number, last: number];
export function readTime(typed: string, now: number): Span | null {
  const text = typed.trim().toLowerCase();
  if (/^((un)?till? |up to |to )?(today|now|date|present|current|ongoing)$/.test(text))
    return [now, now];
  const years = (text.match(/(?<!\d)(19|20)\d\d(?!\d)/g) ?? []).map(Number);
  const [year] = years;
  if (year === undefined) return null;
  // "2016 - 2020" in one box.
  if (years.length > 1) return [Math.min(...years) * 12, Math.max(...years) * 12 + 11];
  const word = /[a-z]{3,}/.exec(text)?.[0].slice(0, 3);
  const named = word ? months.indexOf(word) : -1;
  if (named >= 0) return [year * 12 + named, year * 12 + named];
  const digits = /(?<!\d)(0?[1-9]|1[0-2])[/.-](?:19|20)\d\d|(?:19|20)\d\d-(0[1-9]|1[0-2])/.exec(
    text,
  );
  const count = Number(digits?.[1] ?? digits?.[2] ?? 0);
  return count ? [year * 12 + count - 1, year * 12 + count - 1] : [year * 12, year * 12 + 11];
}

/** `today` as "2026-12-28". */
export function adviceFor(cv: Cv, today: string): Tip[] {
  const tips: Tip[] = [];
  const add = (kind: Tip["kind"], box: string, text: string) => tips.push({ kind, box, text });
  const now = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;

  if (!cv.phone.trim() && !cv.email.trim())
    add("missing", "phone", "Add a phone number or an email, so that an employer can reach you.");
  if (cv.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(cv.email.trim()))
    add("check", "email", "Check your email. It should look like name@mail.com.");
  if (cv.phone.trim() && cv.phone.replace(/\D/g, "").length < 7)
    add("check", "phone", "Check your phone number. It looks too short.");

  if (!isHidden(cv, "summary") && cv.summary.trim().length > LONG_SUMMARY)
    add("long", "summary", "This is long. Try two or three sentences: employers read those first.");

  for (const list of ["work", "volunteer"] as const) {
    if (isHidden(cv, list)) continue;
    cv[list].forEach((entry, i) => {
      if (isEmptyEntry(entry)) return;
      const at = `${list}:${i}`;
      if (!entry.job.trim())
        add("missing", `${at}:job`, "Say what your job was, such as Cashier or Class treasurer.");
      const lines = linesOf(entry.did);
      if (lines.some((line) => line.length > LONG_LINE))
        add("long", `${at}:did`, "One line is long. Try to make two short lines of it.");
      else if (lines.length > MANY_LINES)
        add("long", `${at}:did`, `These are ${lines.length} lines. Try to keep the best six.`);
      const [from, to] = [readTime(entry.from, now), readTime(entry.to, now)];
      if (from && to && from[0] > to[1])
        add("check", `${at}:to`, "Check these dates. The end comes before the start.");
    });
  }
  // Dates that are the wrong way round would show gaps that are none.
  const slip = tips.some(({ kind, box }) => kind === "check" && box.endsWith(":to"));
  const gap = slip ? null : gapOf(cv, now);
  if (gap) add("gap", gap.box, gap.text);

  const parts = (["work", "education", "skills", "volunteer"] as const).filter(
    (step) => !isHidden(cv, step) && hasText(cv, step),
  );
  if (parts.length === 0)
    add("missing", "work:0:job", "Add work, school or skills. So far an employer sees none.");
  return tips;
}

/**
 * The first long time without work, school or volunteer work. Every date gets the benefit of
 * the doubt: "2019" may mean its first or its last day, and a diploma took up to four years.
 */
function gapOf(cv: Cv, now: number): { box: string; text: string } | null {
  const spans: { start: number; end: number; box: string }[] = [];
  for (const list of ["work", "volunteer"] as const) {
    if (isHidden(cv, list)) continue;
    cv[list].forEach((entry, i) => {
      if (isEmptyEntry(entry)) return;
      // Without a readable start it may fill any gap; without an end it may still go on.
      const start = readTime(entry.from, now)?.[0] ?? 0;
      const both = entry.to.trim() ? entry.to : /\d{4}\D+\d{4}/.exec(entry.from)?.[0];
      const end = readTime(both ?? "", now)?.[1] ?? Infinity;
      spans.push({ start, end, box: `${list}:${i}:to` });
    });
  }
  const jobs = spans.length;
  for (const { year } of isHidden(cv, "education") ? [] : cv.education) {
    const at = readTime(year, now);
    if (at) spans.push({ start: at[0] - 48, end: at[1], box: "" });
  }
  if (jobs < 2) return null;
  let last: (typeof spans)[number] | null = null;
  for (const span of spans.toSorted((a, b) => a.start - b.start)) {
    if (last?.box && span.box && span.start - last.end - 1 >= GAP)
      return {
        box: last.box,
        text: `Nothing stands between ${Math.floor(last.end / 12)} and ${Math.floor(span.start / 12)}. That is fine. If you studied, helped your family or volunteered then, you can add it.`,
      };
    if (!last || span.end > last.end) last = span;
  }
  return null;
}
