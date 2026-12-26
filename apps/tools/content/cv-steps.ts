// The ten steps of a CV and their names. In a file of its own, because the front page needs
// only these words and none of the help.

/** The parts of a CV below the name. They can be moved and hidden. */
export const cvSectionList = [
  "summary",
  "work",
  "education",
  "skills",
  "certificates",
  "languages",
  "volunteer",
  "references",
  "own",
] as const;
export type CvSection = (typeof cvSectionList)[number];

/** Your details always come first and always stand on the CV. */
export const cvStepList = ["details", ...cvSectionList] as const;
export type CvStep = (typeof cvStepList)[number];

export const cvSteps: Record<CvStep, string> = {
  details: "Your details",
  summary: "Summary",
  work: "Work",
  education: "Education",
  skills: "Skills",
  certificates: "Certificates",
  languages: "Languages",
  volunteer: "Volunteer work",
  references: "References",
  own: "Your own section",
};

/** The titles that stand on the paper. A person can change every one of them. */
export type CvTitle = "contact" | CvSection;
export const cvTitleList: readonly CvTitle[] = ["contact", ...cvSectionList];
export const cvTitles: Record<CvTitle, string> = {
  contact: "Contact",
  summary: "Summary",
  work: "Work",
  education: "Education",
  skills: "Skills",
  certificates: "Certificates",
  languages: "Languages",
  volunteer: "Volunteer work",
  references: "References",
  own: "More about me",
};

/** The looks. They are here because three of them change the order of the steps. */
export const cvLookList = [
  "simple",
  "classic",
  "shaded",
  "compact",
  "modern",
  "light-side",
  "top-color",
  "timeline",
  "professional",
  "results-first",
  "two-columns",
  "initials",
  "student",
  "skills-first",
  "driver",
  "fresh-start",
] as const;
export type CvLook = (typeof cvLookList)[number];

/** What comes first in these looks. The other parts follow in the usual order. */
const first: Partial<Record<CvLook, readonly CvSection[]>> = {
  student: ["summary", "education", "work", "volunteer"],
  "skills-first": ["skills", "summary", "work", "volunteer"],
  driver: ["summary", "certificates", "skills"],
};
/** The parts in this order, and the ones it does not name behind them. */
export const inOrder = (parts: readonly CvSection[]): CvSection[] => [
  ...parts,
  ...cvSectionList.filter((section) => !parts.includes(section)),
];
export const lookOrder = (look: CvLook): readonly CvSection[] => inOrder(first[look] ?? []);
