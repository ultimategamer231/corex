// The box behind every text of a CV (TOOL-18): its label, its value, and what a new value
// changes. A tap on the paper names the box, and the form uses the same ones.
import { cvStepList, type CvStep, type CvTitle, cvTitleList, cvTitles } from "@/content/cv-steps";
import type { Box } from "../invoice/boxes";
import {
  type Cv,
  type CvJob,
  type CvNumber,
  type CvPerson,
  type CvSchool,
  firstTitle,
  limits,
  titleOf,
} from "./draft";
import { cutText } from "../saved-text";

type Part = Pick<Box, "label" | "longest" | "lines">;

const single = {
  name: { label: "Your name", longest: limits.name },
  role: { label: "Your job, or the work you look for", longest: limits.role },
  phone: { label: "Phone", longest: limits.contact },
  email: { label: "Email", longest: limits.contact },
  place: { label: "Where you live", longest: limits.contact },
  link: { label: "Website or LinkedIn", longest: limits.link },
  summary: { label: "About you, in two or three sentences", longest: limits.summary, lines: true },
  skills: { label: "Your skills, one on each line", longest: limits.list, lines: true },
  certificates: {
    label: "Your certificates, one on each line",
    longest: limits.list,
    lines: true,
  },
  languages: { label: "Your languages, one on each line", longest: limits.list, lines: true },
  own: { label: "Your own lines", longest: limits.list, lines: true },
} as const satisfies Record<string, Part>;
type Single = keyof typeof single;

const job: Record<keyof CvJob, Part> = {
  job: { label: "Job", longest: limits.job },
  place: { label: "Company and place", longest: limits.place },
  from: { label: "From", longest: limits.date },
  to: { label: "To", longest: limits.date },
  did: { label: "What you did", longest: limits.did, lines: true },
};
const school: Record<keyof CvSchool, Part> = {
  title: { label: "Diploma, degree or class", longest: limits.job },
  school: { label: "School and place", longest: limits.school },
  year: { label: "Year", longest: limits.date },
  more: { label: "Marks or subjects", longest: limits.more, lines: true },
};
const person: Record<keyof CvPerson, Part> = {
  name: { label: "Name", longest: limits.person },
  about: { label: "Job and company", longest: limits.about },
  contact: { label: "Phone or email", longest: limits.contact },
};
const number: Record<keyof CvNumber, Part> = {
  number: { label: "Number", longest: limits.number },
  about: { label: "What it says", longest: limits.numberAbout },
};
/** The parts that are lists of entries, and the boxes of one entry. */
export const cvLists = {
  work: job,
  volunteer: { ...job, place: { label: "Where", longest: limits.place } },
  education: school,
  references: person,
} as const;
export type CvList = keyof typeof cvLists;

const lists = { ...cvLists, numbers: number } as const;

const has = <T extends object>(object: T, name: string): name is Extract<keyof T, string> =>
  Object.hasOwn(object, name);
const isTitle = (name: string): name is CvTitle => has(cvTitles, name);

/** The names of the boxes of one entry: "work:0:job". */
export const entryBoxes = (list: CvList, i: number): string[] =>
  Object.keys(cvLists[list]).map((part) => `${list}:${i}:${part}`);

/** The step on which a box stands, to go there from a tip. */
export function stepOf(name: string): CvStep {
  const [first = ""] = name.split(":");
  return cvStepList.find((step) => step === first) ?? "details";
}

/** The box with this name, or null when the CV has none. */
export function boxOf(cv: Cv, name: string): Box | null {
  const [group = "", first = "", second = ""] = name.split(":");
  if (group === "title")
    return isTitle(first)
      ? {
          name,
          label: `Title “${firstTitle(cv, first)}”`,
          value: titleOf(cv, first),
          longest: limits.title,
          title: firstTitle(cv, first),
        }
      : null;
  if (has(lists, group) && first) {
    const parts: Record<string, Part> = lists[group];
    const part = Object.hasOwn(parts, second) ? parts[second] : undefined;
    const entry = cv[group][Number(first)] as Record<string, string> | undefined;
    return part && entry ? { name, value: entry[second] ?? "", ...part } : null;
  }
  return has(single, name) ? { name, value: cv[name satisfies Single], ...single[name] } : null;
}

/** The CV with another text in one box. A name that is no box changes nothing. */
export function setBox(cv: Cv, name: string, typed: string): Cv {
  const box = boxOf(cv, name);
  if (!box) return cv;
  const value = cutText(typed, box.longest);
  const [group = "", first = "", second = ""] = name.split(":");
  if (group === "title")
    return { ...cv, style: { ...cv.style, titles: { ...cv.style.titles, [first]: value } } };
  if (has(lists, group) && first) {
    const list = cv[group].map((entry, i) =>
      i === Number(first) ? { ...entry, [second]: value } : entry,
    );
    return { ...cv, [group]: list };
  }
  return { ...cv, [name]: value };
}

/** A title as it was at first. */
export function putTitleBack(cv: Cv, name: string): Cv {
  const titles = Object.fromEntries(
    Object.entries(cv.style.titles).filter(([title]) => `title:${title}` !== name),
  );
  return { ...cv, style: { ...cv.style, titles } };
}

/** All texts for the list next to the paper, and the titles that were emptied. */
export function boxesOf(cv: Cv, drawn: readonly string[]): Box[] {
  const names = new Set(drawn.filter((name) => !name.startsWith("fixed:")));
  for (const title of cvTitleList) if (cv.style.titles[title] === "") names.add(`title:${title}`);
  return [...names].flatMap((name) => boxOf(cv, name) ?? []);
}
