import * as z from "zod/mini";
import {
  type CvSection,
  cvSectionList,
  type CvStep,
  cvStepList,
  type CvTitle,
  cvTitleList,
  cvTitles,
  cvLookList,
  inOrder,
  lookOrder,
} from "@/content/cv-steps";
import { cvHeadList, cvLetterList, cvLookTitles, cvSizeList } from "@/content/cv-looks";
import { savedPicture } from "../draw/open-picture";
import { fileName } from "../files";
import { cutText, savedChoice, savedColor, savedText, savedYes } from "../saved-text";

/** How long each box may be. There is none for an ID, religion, tribe or marriage (TOOL-15). */
export const limits = {
  name: 60,
  role: 80,
  contact: 80,
  link: 100,
  summary: 800,
  job: 80,
  place: 100,
  date: 24,
  did: 1200,
  school: 100,
  more: 200,
  list: 800,
  person: 60,
  about: 120,
  title: 40,
  number: 12,
  numberAbout: 40,
  jobs: 12,
  schools: 8,
  people: 4,
  numbers: 3,
} as const;

const job = z.object({
  job: savedText(limits.job),
  place: savedText(limits.place),
  from: savedText(limits.date),
  to: savedText(limits.date),
  did: savedText(limits.did),
});
export type CvJob = z.infer<typeof job>;
export const newJob = (): CvJob => ({ job: "", place: "", from: "", to: "", did: "" });

const school = z.object({
  title: savedText(limits.job),
  school: savedText(limits.school),
  year: savedText(limits.date),
  more: savedText(limits.more),
});
export type CvSchool = z.infer<typeof school>;
export const newSchool = (): CvSchool => ({ title: "", school: "", year: "", more: "" });

const person = z.object({
  name: savedText(limits.person),
  about: savedText(limits.about),
  contact: savedText(limits.contact),
});
export type CvPerson = z.infer<typeof person>;
export const newPerson = (): CvPerson => ({ name: "", about: "", contact: "" });

const number = z.object({
  number: savedText(limits.number),
  about: savedText(limits.numberAbout),
});
export type CvNumber = z.infer<typeof number>;

/** At least one, so that there is always a box to type in. */
const some = <T>(one: z.ZodMiniType<T>, most: number, blank: () => T) =>
  z.pipe(
    z.catch(z.array(one), []),
    z.transform((list) => (list.length ? list.slice(0, most) : [blank()])),
  );

const isSection = (word: unknown): word is CvSection =>
  (cvSectionList as readonly unknown[]).includes(word);
const sections = (saved: unknown): CvSection[] =>
  Array.isArray(saved) ? [...new Set(saved.filter(isSection))] : [];

/** null: as the look wants it. */
const orLook = <T extends string>(list: readonly T[]) =>
  z.catch(z.nullable(z.enum(list as readonly [T, ...T[]])), null);

const style = z.object({
  look: savedChoice(cvLookList, "simple"),
  letters: orLook(cvLetterList),
  heads: orLook(cvHeadList),
  size: savedChoice(cvSizeList, "normal"),
  color: z.catch(z.nullable(savedColor), null),
  titles: z.pipe(
    z.catch(z.record(z.string(), z.unknown()), {}),
    z.transform((saved) => {
      const titles: Partial<Record<CvTitle, string>> = {};
      for (const title of cvTitleList) {
        const text = saved[title];
        if (typeof text === "string") titles[title] = cutText(text, limits.title);
      }
      return titles;
    }),
  ),
});
export type CvStyle = z.infer<typeof style>;

const cv = z.object({
  name: savedText(limits.name),
  role: savedText(limits.role),
  phone: savedText(limits.contact),
  email: savedText(limits.contact),
  place: savedText(limits.contact),
  link: savedText(limits.link),
  photo: z.catch(z.nullable(savedPicture), null),
  photoOn: savedYes,
  summary: savedText(limits.summary),
  work: some(job, limits.jobs, newJob),
  education: some(school, limits.schools, newSchool),
  /** One on each line, as in the next two. */
  skills: savedText(limits.list),
  certificates: savedText(limits.list),
  languages: savedText(limits.list),
  volunteer: some(job, limits.jobs, newJob),
  references: some(person, limits.people, newPerson),
  own: savedText(limits.list),
  /** Always three: "38", "people in my team". Only "Results first" shows them. */
  numbers: z.pipe(
    z.catch(z.array(number), []),
    z.transform((list): CvNumber[] =>
      Array.from({ length: limits.numbers }, (_, i) => list[i] ?? { number: "", about: "" }),
    ),
  ),
  /** Where the person's own order counts; null: the order of the look. */
  order: z.pipe(
    z.optional(z.unknown()),
    z.transform((saved): CvSection[] | null => {
      const known = sections(saved);
      // A part of a newer version comes to the end, and none is ever missing.
      return known.length ? inOrder(known) : null;
    }),
  ),
  hidden: z.pipe(
    z.optional(z.unknown()),
    z.transform((saved): CvSection[] => (Array.isArray(saved) ? sections(saved) : ["own"])),
  ),
  style: z.pipe(
    z.optional(z.unknown()),
    z.transform((saved): CvStyle => style.safeParse(saved ?? {}).data ?? style.parse({})),
  ),
  /** The step the person was at, to go on there. */
  at: savedChoice([...cvStepList, "ready"], "details"),
});
export type Cv = z.infer<typeof cv>;

export const emptyCv = (): Cv => cv.parse({});
/** Whatever was saved, made fit for use. */
export const readCv = (saved: unknown): Cv => cv.safeParse(saved ?? {}).data ?? emptyCv();

const typed = (...texts: string[]) => texts.some((text) => text.trim());
export const isEmptyEntry = (entry: CvJob | CvSchool | CvPerson): boolean =>
  !typed(...Object.values(entry));

/** Something was typed in this part. */
export function hasText(cv: Cv, step: CvStep): boolean {
  if (step === "details") return typed(cv.name, cv.role, cv.phone, cv.email, cv.place, cv.link);
  const part = cv[step];
  return typeof part === "string" ? typed(part) : part.some((entry) => !isEmptyEntry(entry));
}

/** Nothing was typed that anybody would miss. */
export const isUntouched = (cv: Cv): boolean =>
  !cv.photo &&
  cv.numbers.every((one) => !typed(one.number, one.about)) &&
  cvStepList.every((step) => !hasText(cv, step));

export const titleOf = (cv: Cv, title: CvTitle): string =>
  cv.style.titles[title] ?? firstTitle(cv, title);
/** The title before anybody changed it. */
export const firstTitle = (cv: Cv, title: CvTitle): string =>
  cvLookTitles[cv.style.look]?.[title] ?? cvTitles[title];

export const orderOf = (cv: Cv): readonly CvSection[] => cv.order ?? lookOrder(cv.style.look);
export const isHidden = (cv: Cv, step: CvStep): boolean =>
  step !== "details" && cv.hidden.includes(step);
/** The parts that stand on the paper: not hidden, and with words in them. */
export const shownSections = (cv: Cv): CvSection[] =>
  orderOf(cv).filter((section) => !isHidden(cv, section) && hasText(cv, section));

/** The list with one entry a place further up (-1) or down (1). */
export function moved<T>(list: readonly T[], i: number, by: -1 | 1): T[] {
  const [entry, other] = [list[i], list[i + by]];
  if (entry === undefined || other === undefined) return [...list];
  return list.map((one, n) => (n === i ? other : n === i + by ? entry : one));
}
export const moveSection = (cv: Cv, section: CvSection, by: -1 | 1): Cv => {
  const order = orderOf(cv);
  return { ...cv, order: moved(order, order.indexOf(section), by) };
};
export const hideSection = (cv: Cv, section: CvSection, hide: boolean): Cv => ({
  ...cv,
  hidden: hide
    ? [...cv.hidden.filter((one) => one !== section), section]
    : cv.hidden.filter((one) => one !== section),
});

/** The steps in the order of the paper. */
export const stepsOf = (cv: Cv): CvStep[] => ["details", ...orderOf(cv)];
/** The next or the last step that is not hidden; null at both ends. */
export function besideStep(cv: Cv, step: CvStep, by: -1 | 1): CvStep | null {
  const steps = stepsOf(cv);
  for (let i = steps.indexOf(step) + by; ; i += by) {
    const found = steps[i];
    if (!found) return null;
    if (!isHidden(cv, found)) return found;
  }
}

/** A list with one thing on each line. Signs that people type before a line are left out. */
export const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-–—•*·▪●]+\s+/, "").trim())
    .filter(Boolean);

/** "Today" at the end of a time is written small: "March 2023 to today". */
export const endOf = (to: string): string =>
  /^(today|now|present|current)$/i.test(to.trim()) ? to.trim().toLowerCase() : to.trim();
export const timeOf = ({ from, to }: Pick<CvJob, "from" | "to">): string =>
  [from.trim(), endOf(to)].filter(Boolean).join(" to ");

/** Up to two letters for the look "Initials". */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => /^\p{L}/u.test(word));
  const [first, last] = [words[0], words.length > 1 ? words.at(-1) : undefined];
  return [first, last].map((word) => [...(word ?? "")][0]?.toUpperCase() ?? "").join("");
}

/** Mary-Doe-CV, so that an employer finds the file again. */
export const cvFile = (cv: Cv): string => (cv.name.trim() ? fileName(cv.name, "CV") : "My-CV");

/* ---------- Words to tap ---------- */

/** A new line that begins with this word, ready to be finished. */
export const startLine = (text: string, word: string): string =>
  `${text.trimEnd()}${text.trim() ? "\n" : ""}${word} `;
/** The same inside a paragraph. */
export const startSentence = (text: string, word: string): string =>
  `${text.trimEnd()}${text.trim() ? " " : ""}${word} `;

const sameWords = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const partsOf = (line: string) =>
  line
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
/** "good" or "speak and read": how well, and not one more language. */
const isLevel = (part: string) =>
  /^[^\p{Lu}]/u.test(part) ||
  /\b(good|fluent|little|basic|native|first|mother|beginner|fair|excellent|perfect)\b/i.test(part);

/** Whether a word is in the text already: on its own line, or in a line of several. */
export const hasLine = (text: string, word: string): boolean =>
  linesOf(text).some((line) => partsOf(line).some((part) => sameWords(part, word)));
/**
 * Adds a line, or takes the word away again with what belongs to it: a level or a year. Other
 * words of the same line stay.
 */
export function toggleLine(text: string, word: string): string {
  if (!hasLine(text, word)) return [...linesOf(text), word].join("\n");
  return linesOf(text)
    .flatMap((line) => {
      const parts = partsOf(line);
      const at = parts.findIndex((part) => sameWords(part, word));
      if (at < 0) return [line];
      let end = at + 1;
      while (end < parts.length && /^(?:\P{L}+|\p{Ll}.*)$/u.test(parts[end] ?? "")) end++;
      return [...parts.slice(0, at), ...parts.slice(end)].join(", ") || [];
    })
    .join("\n");
}

/** Languages of one line, each with its level: "English, good, Bassa" are two. */
const languagesOf = (line: string): { language: string; level: string }[] => {
  const found: { language: string; level: string }[] = [];
  for (const part of partsOf(line)) {
    const last = found.at(-1);
    if (last && isLevel(part)) last.level = [last.level, part].filter(Boolean).join(", ");
    else found.push({ language: part, level: "" });
  }
  return found;
};
const lastOf = (text: string) => languagesOf(linesOf(text).at(-1) ?? "").at(-1);
/** The last language of the text, which the four levels belong to. */
export const lastLanguage = (text: string): string => lastOf(text)?.language ?? "";
export const lastLevel = (text: string): string => lastOf(text)?.level ?? "";
/** Gives the last language a level. Several in one line get a line each, so nothing is lost. */
export function withLevel(text: string, level: string): string {
  const lines = linesOf(text);
  const all = languagesOf(lines.at(-1) ?? "");
  const last = all.at(-1);
  if (!last) return text;
  last.level = level;
  return [
    ...lines.slice(0, -1),
    ...all.map((one) => [one.language, one.level].filter(Boolean).join(", ")),
  ].join("\n");
}
