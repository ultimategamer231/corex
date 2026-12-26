import type { CvStep } from "./cv-steps";

/** Words to tap, so that nobody starts with an empty box. */
type Words = { label: string; words: readonly string[] };
export type CvHelp = {
  words?: Words;
  /** What another person wrote here. All people are invented. */
  example: readonly string[];
  tip: { title: string; text: string };
};

export const cvHelp: Record<Exclude<CvStep, "details">, CvHelp> = {
  summary: {
    words: {
      label: "Ways to begin",
      words: ["I have worked as", "I finished school in", "I am good at", "I am looking for"],
    },
    example: [
      "Accounts clerk with five years in trade and retail. I keep US and Liberian dollar books that balance, and I explain numbers in plain words.",
    ],
    tip: {
      title: "You are looking for your first job?",
      text: "Say what you finished, what you are good at and what work you want. For example: “I finished high school in 2026 with good marks in Mathematics. I am on time, I learn fast, and I like working with people.”",
    },
  },
  work: {
    words: {
      label: "Good words to start with",
      words: [
        "Managed",
        "Trained",
        "Sold",
        "Counted",
        "Prepared",
        "Repaired",
        "Served",
        "Recorded",
        "Organized",
        "Delivered",
        "Taught",
        "Built",
        "Cooked",
        "Cleaned",
      ],
    },
    example: [
      "Served about 90 customers a day and balanced the drawer each evening",
      "Trained three new cashiers",
    ],
    tip: {
      title: "You never had a paid job?",
      text: "Write what you did in the family shop, at church, at school or in your community. An employer wants to see that people could count on you.",
    },
  },
  education: {
    words: {
      label: "Often written here",
      words: [
        "WASSCE",
        "High school diploma",
        "Associate degree",
        "Bachelor’s degree",
        "Vocational certificate",
      ],
    },
    example: ["Diploma in Accounting", "Harbor Technical College, 2020"],
    tip: {
      title: "You did not finish school?",
      text: "Write the last class you completed and the year. Training in a workshop or a trade counts too.",
    },
  },
  skills: {
    words: {
      label: "Tap what fits you",
      words: [
        "Customer service",
        "Cash handling",
        "Excel",
        "Typing",
        "Driving",
        "Stock counting",
        "Bookkeeping",
        "Public speaking",
        "Teaching children",
        "Cooking for groups",
        "Sewing",
        "Repairing phones",
        "Carpentry",
        "Farming",
        "Leading a team",
        "First aid",
      ],
    },
    example: ["Bank reconciliation", "Brakes and tires", "Mental arithmetic"],
    tip: {
      title: "Not sure what you are good at?",
      text: "Think of what people ask you to help with: counting money, fixing a phone, cooking for many people, speaking in front of the class.",
    },
  },
  certificates: {
    words: {
      label: "Often written here",
      words: ["First Aid", "Driver’s license", "Computer course", "Food hygiene"],
    },
    example: ["Excel for Business, 2022", "Driver’s license, class C"],
    tip: {
      title: "You have no certificate yet?",
      text: "Leave this empty. A part without words does not show on your CV.",
    },
  },
  languages: {
    words: {
      label: "Languages",
      words: [
        "English",
        "Kpelle",
        "Bassa",
        "Dan (Gio)",
        "Mano",
        "Kru",
        "Grebo",
        "Loma",
        "Vai",
        "Kissi",
        "Krahn",
        "Gola",
        "Gbandi",
        "Mandingo",
        "Mende",
        "French",
      ],
    },
    example: ["English, fluent", "Kpelle, first language", "Bassa, good"],
    tip: {
      title: "Every language counts",
      text: "An employer who serves customers is glad about each one. Write the languages of your family too.",
    },
  },
  volunteer: {
    words: {
      label: "Good words to start with",
      words: ["Led", "Helped", "Collected", "Organized", "Taught", "Planned", "Cooked", "Cleaned"],
    },
    example: ["Led a team of 12 young people for four weekends"],
    tip: {
      title: "What counts here?",
      text: "Church, school clubs, sports teams, a community clean-up, helping at a clinic. All work you did without pay.",
    },
  },
  references: {
    example: ["Mr. Peter Flomo", "Manager, Bright Harbor Trading"],
    tip: {
      title: "Whom can you name?",
      text: "Someone who knows your work: a boss, a teacher, a class sponsor or a church leader. Do not name your family, and ask each person first.",
    },
  },
  own: {
    words: { label: "Ideas for the title", words: ["Awards", "Projects", "Hobbies", "Travel"] },
    example: ["Best student in Mathematics, 2025", "Captain of the school football team"],
    tip: {
      title: "You do not need this part",
      text: "It has room for whatever fits nowhere else. Leave it empty, and it does not show on your CV.",
    },
  },
};

export const cvLevels = ["first language", "fluent", "good", "a little"] as const;

/** TOOL-15: said where the details are typed, and again before the download. */
export const cvNeverAsk = {
  title: "What we never ask:",
  text: "your ID number, religion, tribe or marital status. An employer does not need them to judge your work.",
} as const;
