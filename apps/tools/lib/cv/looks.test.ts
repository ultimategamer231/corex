import { beforeAll, describe, expect, it } from "vitest";
import { readyColors } from "@/content/colors";
import { cvHeadList, cvLetterList, cvSizeList } from "@/content/cv-looks";
import { type CvLook, cvLookList, cvSectionList } from "@/content/cv-steps";
import { contrastRatio } from "../draw/color";
import type { Page, Picture } from "../draw/page";
import { CUBIC, eachStep, type Path, pointsOf } from "../draw/path";
import { pagesToPdf } from "../draw/pdf";
import { faults, fontsFromDisk, readPdf } from "../draw/testing";
import { letterReport } from "../draw/text";
import { boxOf, setBox } from "./boxes";
import { type Cv, linesOf, orderOf, readCv } from "./draft";
import { cvColor, cvDraw } from "./looks";
import { comfort, cvSamples, mary } from "./samples";

beforeAll(fontsFromDisk);

const draw = (cv: Cv, mark = true) => cvDraw(cv, null, mark)(letterReport());
const wordsOf = (page: Page) => page.items.flatMap((i) => (i.kind === "text" ? [i] : []));
const bare = (text: string) => text.replace(/\s+/g, "");
const joined = (pages: Page[], from: string) =>
  bare(
    pages
      .flatMap(wordsOf)
      .filter((w) => w.from === from)
      .map((w) => w.text)
      .join(""),
  );
const lowFaults = (page: Page) => {
  const line = wordsOf(page).find((w) => w.from === "fixed:corex");
  return wordsOf(page)
    .filter((w) => !["fixed:corex", "fixed:page"].includes(w.from) && line && w.y > line.y - 14)
    .map((w) => `too low: ${w.text}`);
};

/** Letters that are hard to read on what lies below them. */
function lowContrast(page: Page): string[] {
  const found: string[] = [];
  const grounds: { path: Path; color: string }[] = [];
  for (const item of page.items) {
    if (item.kind === "fill") grounds.push({ path: item.path, color: item.color });
    if (item.kind !== "text") continue;
    const [x, y] = [item.x + 1, item.y - item.style.size * 0.3];
    const below = grounds.findLast(({ path }) => {
      const xs: number[] = [];
      const ys: number[] = [];
      eachStep(path, (op, at) => {
        for (let i = at; i < at + pointsOf[op as 0]; i += 2) {
          xs.push(path[i] ?? 0);
          ys.push(path[i + 1] ?? 0);
        }
      });
      return (
        x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)
      );
    });
    const ground = below?.color ?? "#ffffff";
    const ratio = contrastRatio(item.style.color, ground);
    if (ratio < 4.5)
      found.push(`${item.text}: ${item.style.color} on ${ground}, ${ratio.toFixed(2)}`);
  }
  return found;
}

/** All texts of a CV with the box they stand in, as they must be on paper. */
function typed(cv: Cv): [string, string][] {
  const all: [string, string][] = (
    ["name", "role", "phone", "email", "place", "link", "summary"] as const
  ).map((box) => [box, cv[box]]);
  for (const list of ["work", "volunteer", "education", "references"] as const)
    cv[list].forEach((entry, i) => {
      for (const [key, value] of Object.entries(entry))
        all.push([`${list}:${i}:${key}`, value as string]);
    });
  for (const list of ["skills", "certificates", "languages", "own"] as const)
    all.push([list, linesOf(cv[list]).join("")]);
  return all.filter(([, value]) => value.trim());
}

const inLook = (cv: Cv, look: CvLook, style: Partial<Cv["style"]> = {}): Cv => ({
  ...cv,
  style: { ...cv.style, ...style, look },
});
const three = [
  { number: "38", about: "people in my team" },
  { number: "14%", about: "lower fuel costs" },
  { number: "1,000,000+", about: "bags of rice brought to nine counties" },
];

function check(cv: Cv) {
  const pages = draw(cv);
  pages.forEach((page, n) => {
    expect([...faults(page), ...lowFaults(page)], `page ${n + 1}`).toEqual([]);
    expect(wordsOf(page).filter((w) => w.from === "fixed:corex")).toHaveLength(1);
    expect(wordsOf(page).find((w) => w.from === "fixed:page")?.text).toBe(
      pages.length > 1 ? `${n + 1} / ${pages.length}` : undefined,
    );
    // No title at the foot of a page with its words on the next: something stands below it
    // in its own column, or beside it.
    const spots = page.spots.filter((s) => !s.from.startsWith("fixed:"));
    for (const title of spots.filter((s) => s.from.startsWith("title:") && s.y > page.h - 240))
      expect(
        spots.some((s) => !s.from.startsWith("title:") && s.y > title.y - 6 && s.y < title.y + 70),
        `${title.from} at the foot of page ${n + 1}`,
      ).toBe(true);
  });
  for (const [box, value] of typed(cv)) {
    // The initials come from the name and stand in its box.
    const shown = joined(pages, box);
    if (box === "name") expect(shown, box).toContain(bare(value));
    else if (box.endsWith(":did")) expect(shown.replaceAll("•", ""), box).toBe(bare(value));
    else if (["skills", "certificates", "languages"].includes(box))
      expect(shown.replace(/[,;]/g, ""), box).toBe(bare(value).replace(/[,;]/g, ""));
    else if (/:(to|year)$/.test(box))
      expect(shown.toLowerCase(), box).toBe(bare(value).toLowerCase());
    else expect(shown, box).toBe(bare(value));
  }
}

describe("a CV holds whatever is typed (TOOL-14, TOOL-19)", () => {
  // One test for each look: all its texts in the three sizes, with nothing cut off or lost.
  describe.each(cvLookList)("the look %s", (look) => {
    it.each(cvSizeList)("in %s letters", (size) => {
      for (const cv of Object.values(cvSamples))
        check(inLook({ ...cv, numbers: three }, look, { size }));
    });
    it("in the other letters, and with every style of heading", () => {
      for (const letters of cvLetterList) check(inLook(cvSamples.odd, look, { letters }));
      for (const heads of cvHeadList) {
        check(inLook(cvSamples.long, look, { heads, letters: "book" }));
        check(inLook(mary, look, { heads }));
      }
    });
    it("reads well in every ready color, also on its own ground", () => {
      for (const { color } of readyColors)
        for (const page of draw(inLook(comfort, look, { color }))) {
          expect(lowContrast(page)).toEqual([]);
        }
      // The lightest color that somebody can choose.
      for (const page of draw(inLook(comfort, look, { color: "#ffe680" })))
        expect(lowContrast(page)).toEqual([]);
    });
  });

  it("shows three numbers in one look only, and no empty box without them", () => {
    const boxes = (cv: Cv) => draw(cv).flatMap((page) => page.spots.map((s) => s.from));
    const cv = { ...comfort, numbers: three };
    expect(boxes(inLook(cv, "results-first"))).toContain("numbers:2:about");
    expect(boxes(inLook(cv, "simple")).join()).not.toContain("numbers");
    const empty = three.map(() => ({ number: "", about: " " }));
    const without = draw(inLook({ ...comfort, numbers: empty }, "results-first"));
    expect(without[0]?.items.filter((item) => item.kind === "fill")).toHaveLength(0);
  });

  it("puts the photo into every look, and the initials away", () => {
    const photo: Picture = { width: 600, height: 800, source: {} as CanvasImageSource };
    for (const look of cvLookList) {
      const pages = cvDraw(inLook(cvSamples.long, look), photo, true)(letterReport());
      expect(pages.flatMap((p) => p.items).filter((i) => i.kind === "image")).toHaveLength(1);
      for (const page of pages) expect([...faults(page), ...lowFaults(page)], look).toEqual([]);
    }
    const names = (picture: Picture | null) =>
      cvDraw(
        inLook(mary, "initials"),
        picture,
        true,
      )(letterReport())
        .flatMap(wordsOf)
        .filter((w) => w.from === "name")
        .map((w) => w.text);
    expect(names(null)).toEqual(["MD", "Mary Doe"]);
    expect(names(photo)).toEqual(["Mary Doe"]);
  });

  it("gives a job without a name its own dot on the career line", () => {
    const dots = (job: string) => {
      const work = mary.work.slice(0, 2).map((entry, i) => ({ ...entry, ...(i && { job }) }));
      const bare = work.map((entry, i) => (i ? { ...entry, place: "", from: "", to: "" } : entry));
      const [page] = draw({ ...mary, work: bare, style: { ...mary.style, look: "timeline" } });
      // Round shapes: the dots, and the bullets of the same lines.
      return page?.items.filter((item) => item.kind === "fill" && item.path.includes(CUBIC)).length;
    };

    expect(dots("")).toBe(dots("Cashier"));
  });

  it("puts the first line of a long text beside its title", () => {
    const summary = Array.from({ length: 30 }, (_, i) => `Line ${i}`).join("\n");
    const [page] = draw({ ...mary, summary, style: { ...mary.style, look: "student" } });
    const at = (from: string) => (page ? wordsOf(page) : []).filter((w) => w.from === from);
    const [first, second, third] = at("summary");
    expect(first?.y).toBeCloseTo(at("title:summary")[0]?.y ?? 0, 1);
    expect((second?.y ?? 0) - (first?.y ?? 0)).toBeCloseTo((third?.y ?? 0) - (second?.y ?? 0), 1);
  });

  it("holds any number of jobs at the end of a page", () => {
    for (let lines = 1; lines <= 40; lines += 1) {
      const did = Array.from({ length: lines }, (_, i) => `Line ${i}`).join("\n");
      const pages = draw({ ...mary, work: mary.work.map((job) => ({ ...job, did })) });
      for (const page of pages) expect([...faults(page), ...lowFaults(page)]).toEqual([]);
    }
  });

  it("brings a few lines on a last page back, and shrinks nothing otherwise", () => {
    const size = (cv: Cv) =>
      draw(cv)
        .flatMap(wordsOf)
        .find((w) => w.from === "summary")?.style.size;
    const counts = new Set<string>();
    for (let lines = 1; lines <= 40; lines += 1) {
      const did = Array.from({ length: lines }, (_, i) => `Line ${i}`).join("\n");
      const cv = { ...mary, work: [{ ...mary.work[0], did }] } as Cv;
      const pages = draw(cv);
      counts.add(`${pages.length} ${size(cv)}`);
    }
    expect([...counts]).toEqual(["1 14", "1 13.44", "1 12.88", "2 14"]);
  });

  it("follows the person's order, and leaves out what is hidden or empty", () => {
    const cv = readCv({ ...mary, order: [...cvSectionList].toReversed(), hidden: ["summary"] });
    const titles = draw(cv)
      .flatMap((page) => page.spots.map((s) => s.from))
      .filter((from) => from.startsWith("title:"));
    expect(titles).toEqual(
      orderOf(cv)
        .filter((part) => !["summary", "volunteer", "own"].includes(part))
        .map((part) => `title:${part}`),
    );
  });

  it("opens a box for every text, and shows the new words (TOOL-18)", () => {
    const cv = { ...cvSamples.usual, volunteer: mary.work } as Cv;
    const names = new Set(draw(cv).flatMap((page) => page.spots.map((s) => s.from)));
    expect(names.size).toBeGreaterThan(50);
    for (const name of names) {
      if (name.startsWith("fixed:")) continue;
      expect(boxOf(cv, name)?.value, name).toBeTruthy();
      expect(joined(draw(setBox(cv, name, "Ze")), name), name).toContain("Ze");
    }
  });

  it("makes a color that is too light to read darker (TOOL-23)", () => {
    const pale = { ...mary, style: { ...mary.style, color: "#ffe680" } };
    expect(contrastRatio(cvColor(pale), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the PDF (TOOL-14, TOOL-22)", () => {
  const read = async (cv: Cv, mark: boolean) => {
    const pages = draw(cv, mark);
    return readPdf(await pagesToPdf(pages, { title: "CV", author: cv.name, made: new Date(0) }));
  };
  it("has real text on A4: the name first, then each part with its own lines", async () => {
    const { pages, info } = await read(mary, true);
    expect(info.Author).toBe("Mary Doe");
    expect(pages).toHaveLength(1);
    const [page] = pages;
    expect([Math.round(page?.w ?? 0), Math.round(page?.h ?? 0)]).toEqual([794, 1123]);
    const text = (page?.text ?? "").replace(/\s+/g, " ");
    const inOrder = [
      "Mary Doe",
      "Accounts Clerk",
      "+231 77 000 0142",
      "Summary",
      "books that balance",
      "Work",
      "March 2023 to today",
      "Record 60 to 80 sales",
      "Office Assistant (volunteer)",
      "attendance records of 240 students",
      "Education",
      "Harbor Technical College",
      "Skills",
      "Bookkeeping, Excel, Cash handling",
      "Certificates",
      "Languages",
      "Kpelle, first language",
      "References",
      "Mr. Peter Flomo",
      "Made with Corex Tools",
    ];
    const places = inOrder.map((words) => text.indexOf(words));
    expect(places, text).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  });

  it("names Corex on every page without an account, and nowhere with one", async () => {
    const long = cvSamples.long as Cv;
    const free = await read(long, true);
    expect(free.pages.length).toBeGreaterThan(2);
    for (const page of free.pages) expect(page.text).toContain("Made with Corex Tools");
    const own = await read(long, false);
    expect(own.pages).toHaveLength(free.pages.length);
    for (const page of own.pages) expect(page.text).not.toMatch(/corex/i);
  });
});
