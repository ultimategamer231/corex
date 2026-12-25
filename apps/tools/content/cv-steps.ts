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
