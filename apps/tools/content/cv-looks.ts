import type { CvLook, CvTitle } from "./cv-steps";

/** The 16 looks of a CV in their four groups, and what each one changes in the words. */
export const cvLookGroups: { name: string; looks: readonly CvLook[] }[] = [
  { name: "Simple", looks: ["simple", "classic", "shaded", "compact"] },
  { name: "Modern", looks: ["modern", "light-side", "top-color", "timeline"] },
  {
    name: "Office and management",
    looks: ["professional", "results-first", "two-columns", "initials"],
  },
  { name: "First job", looks: ["student", "skills-first", "driver", "fresh-start"] },
];

export const cvLooks: Record<CvLook, string> = {
  simple: "Simple",
  classic: "Classic",
  shaded: "Shaded",
  compact: "Compact",
  modern: "Modern",
  "light-side": "Light side",
  "top-color": "Top color",
  timeline: "Timeline",
  professional: "Professional",
  "results-first": "Results first",
  "two-columns": "Two columns",
  initials: "Initials",
  student: "Student",
  "skills-first": "Skills first",
  driver: "Driver and trades",
  "fresh-start": "Fresh start",
};

/** Titles that fit the people a look is made for. Their own titles always win. */
export const cvLookTitles: Partial<Record<CvLook, Partial<Record<CvTitle, string>>>> = {
  "two-columns": { summary: "About me" },
  student: { summary: "About me", work: "What I have done" },
  "skills-first": { skills: "What I am good at", work: "What I have done" },
  driver: { certificates: "License and certificates" },
  "fresh-start": { work: "What I have done" },
};

export const cvLetterList = ["plain", "rounded", "book"] as const;
export type CvLetters = (typeof cvLetterList)[number];
export const cvLetters: Record<CvLetters, string> = {
  plain: "Plain",
  rounded: "Rounded",
  book: "Like a book",
};

export const cvHeadList = ["plain", "rule", "band", "bar", "caps", "center"] as const;
export type CvHeads = (typeof cvHeadList)[number];
export const cvHeads: Record<CvHeads, string> = {
  plain: "Plain",
  rule: "Line below",
  band: "Shaded",
  bar: "Bar beside",
  caps: "Line above",
  center: "In the middle",
};

export const cvSizeList = ["small", "normal", "large"] as const;
export type CvSize = (typeof cvSizeList)[number];
export const cvSizes: Record<CvSize, string> = { small: "Small", normal: "Normal", large: "Large" };

/** "Results first" has room for three numbers. */
export const cvNumbers = {
  title: "Your three numbers",
  about: "They stand large at the top. Without numbers the box is left out.",
  examples: [
    { number: "38", about: "people in my team" },
    { number: "14%", about: "lower fuel costs" },
    { number: "240", about: "students taught" },
  ],
} as const;
