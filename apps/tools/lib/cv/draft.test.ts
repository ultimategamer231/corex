import { describe, expect, it } from "vitest";
import { cvSectionList, cvStepList, cvTitleList } from "@/content/cv-steps";
import { adviceFor, readTime } from "./advice";
import { boxesOf, boxOf, cvLists, entryBoxes, putTitleBack, setBox, stepOf } from "./boxes";
import {
  besideStep,
  cvFile,
  emptyCv,
  endOf,
  hasLine,
  hasText,
  hideSection,
  initialsOf,
  isUntouched,
  lastLanguage,
  lastLevel,
  limits,
  linesOf,
  moved,
  moveSection,
  newJob,
  orderOf,
  readCv,
  shownSections,
  startLine,
  startSentence,
  stepsOf,
  timeOf,
  toggleLine,
  withLevel,
} from "./draft";
import { mary } from "./samples";

const today = "2026-12-28";
const tips = (change: object) => adviceFor(readCv({ ...mary, ...change }), today);
const boxes = (change: object) => tips(change).map(({ box }) => box);

describe("a saved CV always opens (TOOL-04)", () => {
  it("starts with one empty job, school and person, and its own section hidden", () => {
    const cv = emptyCv();
    expect(cv.work).toEqual([newJob()]);
    expect(cv.education).toHaveLength(1);
    expect(cv.references).toHaveLength(1);
    expect(cv.hidden).toEqual(["own"]);
    expect(cv.at).toBe("details");
    expect(isUntouched(cv)).toBe(true);
    expect(isUntouched(readCv({ role: "x" }))).toBe(false);
    expect(isUntouched(readCv({ work: [{ ...newJob(), did: "x" }] }))).toBe(false);
  });

  it("makes something useful of anything", () => {
    for (const saved of [null, 7, "x", [], { name: 4, work: "x", order: 5, hidden: {}, at: "?" }])
      expect(readCv(saved)).toEqual(emptyCv());
    const cv = readCv({
      name: "x".repeat(500),
      work: Array.from({ length: 40 }, () => ({ ...newJob(), job: "Clerk", other: 1 })),
      order: ["skills", "nonsense", "skills", "work"],
      hidden: ["work", "details", "work"],
      style: { color: "red", titles: { work: "What I have done", other: "x", skills: 3 } },
    });
    expect(cv.name).toHaveLength(limits.name);
    expect(cv.work).toHaveLength(limits.jobs);
    expect(cv.order?.slice(0, 3)).toEqual(["skills", "work", "summary"]);
    expect(new Set(cv.order).size).toBe(cvSectionList.length);
    expect(cv.hidden).toEqual(["work"]);
    expect(cv.style).toEqual({
      ...emptyCv().style,
      color: null,
      titles: { work: "What I have done" },
    });
    expect(readCv(cv)).toEqual(cv);
  });
});

describe("moving and hiding", () => {
  it("moves a part, and stops at both ends", () => {
    const cv = moveSection(mary, "education", -1);
    expect(orderOf(cv).slice(0, 3)).toEqual(["summary", "education", "work"]);
    expect(stepsOf(cv)[0]).toBe("details");
    expect(orderOf(moveSection(mary, "summary", -1))).toEqual([...cvSectionList]);
    expect(orderOf(moveSection(mary, "own", 1))).toEqual([...cvSectionList]);
    expect(moved(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  it("keeps the words of a hidden part and leaves it out of the CV and the steps", () => {
    const cv = hideSection(mary, "education", true);
    expect(cv.education).toEqual(mary.education);
    expect(shownSections(cv)).not.toContain("education");
    expect(besideStep(cv, "work", 1)).toBe("skills");
    expect(besideStep(cv, "skills", -1)).toBe("work");
    expect(besideStep(cv, "details", -1)).toBeNull();
    expect(besideStep(cv, "references", 1)).toBeNull();
    const back = hideSection(cv, "education", false);
    expect(shownSections(back)).toEqual(shownSections(mary));
    // Empty parts do not show either: Mary has no volunteer work.
    expect(shownSections(mary)).not.toContain("volunteer");
    expect(hasText(mary, "details")).toBe(true);
  });
});

describe("the words on the paper", () => {
  it("reads lists line by line, without the signs in front", () => {
    expect(linesOf("- Excel\r\n\n • Typing \n* 5-day course\n–\n")).toEqual([
      "Excel",
      "Typing",
      "5-day course",
      "–",
    ]);
  });

  it("writes times as people say them", () => {
    expect(timeOf({ from: "March 2023", to: " Today" })).toBe("March 2023 to today");
    expect(timeOf({ from: "2025", to: "" })).toBe("2025");
    expect(timeOf({ from: "", to: "2021" })).toBe("2021");
    expect(endOf("May 2021")).toBe("May 2021");
  });

  it("names the file after the person", () => {
    expect(cvFile(mary)).toBe("Mary-Doe-CV");
    expect(cvFile(readCv({ name: "Hɛlɛna O’Brien-Kɔllie" }))).toBe("Helena-OBrien-Kollie-CV");
    expect(cvFile(emptyCv())).toBe("My-CV");
  });

  it("finds the initials", () => {
    expect(initialsOf("Comfort Gaye")).toBe("CG");
    expect(initialsOf("  élodie  van der Berg (Mrs.) ")).toBe("ÉB");
    expect(initialsOf("Prince")).toBe("P");
    expect(initialsOf("123 !")).toBe("");
  });

  it("puts tapped words where they belong", () => {
    expect(startLine("", "Managed")).toBe("Managed ");
    expect(startLine("Sold phones\n", "Managed")).toBe("Sold phones\nManaged ");
    expect(startSentence("I am on time.", "I am good at")).toBe("I am on time. I am good at ");
    const two = toggleLine(toggleLine("Baking", "Excel"), "Typing");
    expect(two).toBe("Baking\nExcel\nTyping");
    expect(hasLine(two, "excel")).toBe(true);
    expect(toggleLine(two, "Excel")).toBe("Baking\nTyping");
    const spoken = withLevel(toggleLine("English, fluent", "Kpelle"), "good");
    expect(spoken).toBe("English, fluent\nKpelle, good");
    expect([lastLanguage(spoken), lastLevel(spoken)]).toEqual(["Kpelle", "good"]);
    expect(withLevel(spoken, "a little")).toBe("English, fluent\nKpelle, a little");
    expect(toggleLine(spoken, "Kpelle")).toBe("English, fluent");
    expect(withLevel("", "good")).toBe("");
  });
});

describe("the boxes (TOOL-18)", () => {
  const names = [
    ...["name", "role", "phone", "email", "place", "link", "summary", "skills"],
    ...["certificates", "languages", "own"],
    ...cvTitleList.map((title) => `title:${title}`),
    ...(Object.keys(cvLists) as (keyof typeof cvLists)[]).flatMap((list) => entryBoxes(list, 0)),
  ];
  it("changes the one text that was tapped, and nothing else", () => {
    for (const name of names) {
      const changed = setBox(mary, name, "New words");
      expect(boxOf(changed, name)?.value, name).toBe("New words");
      expect(readCv(changed), name).toEqual(changed);
      for (const other of names)
        if (other !== name) expect(boxOf(changed, other)).toEqual(boxOf(mary, other));
    }
  });

  it("refuses names that are no box, and cuts what is too long", () => {
    for (const name of ["", "x", "work", "work:9:job", "work:0:x", "title:x", "photo", "style"])
      expect(setBox(mary, name, "x"), name).toBe(mary);
    expect(setBox(mary, "role", "y".repeat(400)).role).toHaveLength(limits.role);
  });

  it("puts a title back, also an emptied one", () => {
    const cv = setBox(setBox(mary, "title:work", ""), "title:skills", "Strong points");
    expect(boxesOf(cv, []).map(({ name }) => name)).toEqual(["title:work"]);
    expect(putTitleBack(cv, "title:work").style.titles).toEqual({ skills: "Strong points" });
  });

  it("knows the step of each box", () => {
    expect(stepOf("email")).toBe("details");
    expect(stepOf("work:2:to")).toBe("work");
    expect(stepOf("skills")).toBe("skills");
  });
});

it("asks nothing about ID, religion, tribe or marriage (TOOL-15)", () => {
  const keys = (value: unknown): string[] =>
    value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...keys(inner)])
      : [];
  const cv = emptyCv();
  const labels = [
    ...["name", "role", "phone", "email", "place", "link", "summary", "skills", "own"],
    ...["certificates", "languages"],
    ...(Object.keys(cvLists) as (keyof typeof cvLists)[]).flatMap((list) => entryBoxes(list, 0)),
  ].map((name) => boxOf(cv, name)?.label ?? "");
  expect(labels.every(Boolean)).toBe(true);
  const asked = [...keys(cv), ...labels, ...cvStepList].join(" ");
  expect(asked).not.toMatch(
    /\b(id|national|passport|religio\w*|faith|trib\w*|ethnic\w*|marital|married|spouse|gender|sex|age|birth\w*|children)\b/i,
  );
});

describe("the tips", () => {
  it("finds nothing to say about a good CV", () => {
    expect(tips({})).toEqual([]);
  });

  it("asks for a way to reach the person, and looks at odd ones", () => {
    expect(boxes({ phone: "", email: " " })).toEqual(["phone"]);
    expect(boxes({ phone: "" })).toEqual([]);
    expect(boxes({ email: "mary.doe" })).toEqual(["email"]);
    expect(boxes({ email: "mary@mail" })).toEqual(["email"]);
    expect(boxes({ phone: "0770" })).toEqual(["phone"]);
  });

  it("warns of long texts, but not in a hidden part", () => {
    expect(tips({ summary: "Words. ".repeat(80) })[0]?.kind).toBe("long");
    expect(boxes({ summary: "Words. ".repeat(80), hidden: ["summary"] })).toEqual([]);
    const work = (did: string) => ({ work: [{ ...newJob(), job: "Clerk", did }] });
    expect(boxes(work("word ".repeat(40)))).toEqual(["work:0:did"]);
    expect(boxes(work("Sold phones\n".repeat(9)))).toEqual(["work:0:did"]);
    expect(boxes(work("Sold phones\n".repeat(6)))).toEqual([]);
  });

  it("misses a job title, and work or school at all", () => {
    expect(boxes({ work: [{ ...newJob(), place: "Harbor Shop" }] })).toEqual(["work:0:job"]);
    expect(
      adviceFor(readCv({ name: "Mary", phone: "0770 000 142" }), today).map(({ box }) => box),
    ).toEqual(["work:0:job"]);
  });

  it("reads the times that people type", () => {
    const at = (year: number, month: number) => year * 12 + month - 1;
    const now = at(2026, 12);
    expect(readTime("March 2023", now)).toEqual([at(2023, 3), at(2023, 3)]);
    expect(readTime("sept. 2021", now)).toEqual([at(2021, 9), at(2021, 9)]);
    expect(readTime("06/2021", now)).toEqual([at(2021, 6), at(2021, 6)]);
    expect(readTime("2021-06", now)).toEqual([at(2021, 6), at(2021, 6)]);
    expect(readTime("2020", now)).toEqual([at(2020, 1), at(2020, 12)]);
    expect(readTime("since 2020", now)).toEqual([at(2020, 1), at(2020, 12)]);
    expect(readTime("Present", now)).toEqual([now, now]);
    for (const text of ["", "last year", "12", "123456"]) expect(readTime(text, now)).toBeNull();
  });

  const jobs = (...times: [string, string][]) => ({
    work: times.map(([from, to]) => ({ ...newJob(), job: "Clerk", from, to })),
    education: [],
  });
  it("sees an end before the start", () => {
    expect(boxes(jobs(["2021", "2019"]))).toEqual(["work:0:to"]);
    expect(boxes(jobs(["May 2021", "2021"]))).toEqual([]);
  });

  it("speaks gently of a year or more without anything, and never of less", () => {
    const [tip, ...others] = tips(jobs(["2023", "Today"], ["2016", "2019"]));
    expect(others).toEqual([]);
    expect(tip).toMatchObject({ kind: "gap", box: "work:1:to" });
    expect(tip?.text).toContain("between 2019 and 2023. That is fine.");
    expect(boxes(jobs(["2021", "Today"], ["2016", "2019"]))).toEqual(["work:1:to"]);
    expect(boxes(jobs(["2020", "Today"], ["2016", "2019"]))).toEqual([]);
    expect(boxes(jobs(["June 2020", "Today"], ["2016", "January 2020"]))).toEqual([]);
    // School fills it, a longer job covers it, and unreadable dates get the benefit.
    const gap = jobs(["2023", "Today"], ["2016", "2019"]);
    expect(boxes({ ...gap, education: [{ title: "Diploma", year: "2023" }] })).toEqual([]);
    expect(boxes(jobs(["2023", "Today"], ["2016", "2019"], ["2015", "2024"]))).toEqual([]);
    expect(boxes(jobs(["2023", "Today"], ["2016", "2019"], ["long ago", ""]))).toEqual([]);
    expect(boxes(jobs(["2016", "2017"]))).toEqual([]);
    // Without an end, or with one in other words, the job may still go on.
    for (const to of ["", "to date", "till date", "until now", "still there"])
      expect(boxes(jobs(["2024", "Today"], ["2021", to])), to).toEqual([]);
    const school = [{ title: "Diploma", year: "2016 - 2020" }];
    const around = jobs(["Sept 2020", "Today"], ["2015", "June 2017"]);
    expect(boxes({ ...around, education: school })).toEqual([]);
    // Dates that are the wrong way round are named first, and alone.
    expect(boxes(jobs(["2023", "Today"], ["2021", "2019"]))).toEqual(["work:1:to"]);
  });

  it("says nothing about parts that are hidden", () => {
    const [volunteer] = jobs(["2010", "2011"]).work;
    const cv = { ...jobs(["2020", "Today"]), volunteer: [volunteer] };
    expect(boxes(cv)).toEqual(["volunteer:0:to"]);
    expect(boxes({ ...cv, hidden: ["volunteer"] })).toEqual([]);
  });
});

describe("words to tap never take typed words away", () => {
  it("knows several languages in one line", () => {
    const text = "English, Kpelle, Bassa";
    expect(lastLanguage(text)).toBe("Bassa");
    expect(withLevel(text, "good")).toBe("English\nKpelle\nBassa, good");
    expect(withLevel("English, very good", "fluent")).toBe("English, fluent");
    expect(lastLevel("Kpelle\nEnglish, speak and read")).toBe("speak and read");
    expect(hasLine(text, "kpelle")).toBe(true);
    expect(toggleLine(text, "English")).toBe("Kpelle, Bassa");
    expect(toggleLine("English, good, Bassa", "English")).toBe("Bassa");
  });
  it("takes a skill or a certificate away with its year only", () => {
    expect(toggleLine("Excel, Word, PowerPoint", "Excel")).toBe("Word, PowerPoint");
    expect(toggleLine("First Aid, 2023\nTyping", "First Aid")).toBe("Typing");
    expect(toggleLine("Driver’s license, class C", "Driver’s license")).toBe("");
  });
});
