// The CV as a Word file (TOOL-20), to change it later in Word. Its look is simpler than the
// PDF: one column, with the letters, the color and the headings the person chose. It is made
// from what was typed and not from the drawing, with real headings and lists.
import type { CvHeads, CvLetters } from "@/content/cv-looks";
import type { CvSection } from "@/content/cv-steps";
import { tools } from "@/content/tools";
import { mix } from "../draw/color";
import { zip } from "../zip";
import {
  type Cv,
  type CvJob,
  endOf,
  isEmptyEntry,
  linesOf,
  shownSections,
  timeOf,
  titleOf,
} from "./draft";
import { cvColor, lookFacts } from "./looks";

export const wordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Letters that Word has on every computer. */
const fonts: Record<CvLetters, string> = { plain: "Arial", rounded: "Calibri", book: "Georgia" };
/** The text in half points: 10, 11 and 12 points. */
const sizes = { small: 20, normal: 22, large: 24 } as const;

// A4 with 2 cm at each side, in twentieths of a point.
const [WIDTH, HEIGHT, MARGIN] = [11906, 16838, 1134];
const ROOM = WIDTH - 2 * MARGIN;
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** Signs that no XML file may hold are left out: Word would refuse the whole file. */
const safe = (text: string) =>
  text
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

type Words = { text: string; bold?: boolean };
const run = ({ text, bold }: Words) =>
  `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${safe(text)}</w:t></w:r>`;
const soft = (text: string) =>
  `<w:r><w:tab/></w:r><w:r><w:rPr><w:b w:val="0"/><w:color w:val="4A4A52"/></w:rPr><w:t xml:space="preserve">${safe(text)}</w:t></w:r>`;

/** One paragraph. `right` stands at the other end of its first line, such as a year. */
function paragraph(style: string, words: (Words | string)[], right = ""): string {
  const runs = words
    .map((one) => (typeof one === "string" ? { text: one } : one))
    .filter(({ text }) => text.trim());
  if (!runs.length && !right.trim()) return "";
  const end = right.trim() ? soft(right.trim()) : "";
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${runs.map(run).join("")}${end}</w:p>`;
}

const typedLines = (text: string) => text.split(/\r?\n/).map((line) => line.trim());
/** The first in bold, the second after a comma: a diploma and its school. */
const pair = (first: string, second: string, bold: boolean): Words[] => [
  { text: first.trim(), bold },
  { text: `${first.trim() && second.trim() ? ", " : ""}${second.trim()}` },
];

const jobs = (list: CvJob[]) =>
  list.flatMap((job) => [
    paragraph("Heading2", [job.job.trim()], timeOf(job)),
    paragraph("Place", [job.place.trim()]),
    ...linesOf(job.did).map((line) => paragraph("ListBullet", [line])),
  ]);

function part(cv: Cv, section: CvSection): string[] {
  if (section === "summary")
    return typedLines(cv.summary).map((line) => paragraph("Normal", [line]));
  if (section === "work" || section === "volunteer") return jobs(cv[section]);
  if (section === "education")
    return cv.education.flatMap(({ title, school, year, more }) => [
      paragraph("Entry", pair(title, school, true), endOf(year)),
      ...typedLines(more).map((line) => paragraph("Normal", [line])),
    ]);
  if (section === "references")
    return cv.references
      .filter((person) => !isEmptyEntry(person))
      .flatMap(({ name, about, contact }) => [
        paragraph("Entry", pair(name, about, true)),
        paragraph("Normal", [contact.trim()]),
      ]);
  const list = linesOf(cv[section]);
  return section === "own"
    ? list.map((line) => paragraph("Normal", [line]))
    : [paragraph("Normal", [list.join(section === "skills" ? ", " : "; ")])];
}

function body(cv: Cv): string {
  const contact = [cv.phone, cv.email, cv.place, cv.link].map((one) => one.trim()).filter(Boolean);
  const numbers = lookFacts(cv.style.look).numbers
    ? cv.numbers.map(({ number, about }) =>
        paragraph("Normal", [
          { text: number.trim(), bold: true },
          `${number.trim() ? " " : ""}${about.trim()}`,
        ]),
      )
    : [];
  return [
    paragraph("Title", [cv.name.trim()]),
    paragraph("Subtitle", [cv.role.trim()]),
    paragraph("Contact", [contact.join("  |  ")]),
    ...numbers,
    ...shownSections(cv).flatMap((section) => [
      paragraph("Heading1", [titleOf(cv, section)]),
      ...part(cv, section),
    ]),
  ].join("");
}

/** The styles of the file: a change to one in Word changes the whole CV. */
function styles(cv: Cv): string {
  const facts = lookFacts(cv.style.look);
  const font = fonts[cv.style.letters ?? facts.letters];
  const heads: CvHeads = facts.ownHeads ? (cv.style.heads ?? facts.heads) : "rule";
  const size = sizes[cv.style.size];
  const hex = (value: string) => value.slice(1).toUpperCase();
  const color = hex(cvColor(cv));
  const edge = (side: string, width: number, space: number, tone = color) =>
    `<w:pBdr><w:${side} w:val="single" w:sz="${width}" w:space="${space}" w:color="${tone}"/></w:pBdr>`;
  const headings: Record<CvHeads, string> = {
    plain: "",
    rule: edge("bottom", 8, 2),
    center: edge("bottom", 6, 3, hex(mix(cvColor(cv), 40))),
    caps: edge("top", 24, 4),
    bar: edge("left", 36, 7),
    band: `<w:shd w:val="clear" w:color="auto" w:fill="${hex(mix(cvColor(cv), 10))}"/>`,
  };
  const middle =
    facts.letters === "book" && facts.heads === "center" ? '<w:jc w:val="center"/>' : "";
  const tab = `<w:tabs><w:tab w:val="right" w:pos="${ROOM}"/></w:tabs>`;
  const style = (id: string, name: string, paragraphs: string, letters: string, next = "Normal") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="${next}"/><w:qFormat/><w:pPr>${paragraphs}</w:pPr><w:rPr>${letters}</w:rPr></w:style>`;
  const letters = (points: number, tone: string, bold = false) =>
    `${bold ? "<w:b/>" : ""}<w:color w:val="${tone}"/><w:sz w:val="${points}"/><w:szCs w:val="${points}"/>`;
  return `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/><w:color w:val="1B1B1F"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>',
    style(
      "Title",
      "Title",
      `<w:spacing w:after="20" w:line="240" w:lineRule="auto"/>${middle}`,
      letters(size * 2 + 8, color, true),
    ),
    style(
      "Subtitle",
      "Subtitle",
      `<w:spacing w:after="40"/>${middle}`,
      letters(size + 4, "1B1B1F"),
    ),
    style("Contact", "Contact", `<w:spacing w:after="160"/>${middle}`, letters(size - 1, "4A4A52")),
    style(
      "Heading1",
      "heading 1",
      `<w:keepNext/><w:keepLines/>${headings[heads]}<w:spacing w:before="240" w:after="80"/>${heads === "bar" ? '<w:ind w:left="200"/>' : ""}${heads === "center" ? '<w:jc w:val="center"/>' : ""}<w:outlineLvl w:val="0"/>`,
      letters(size + 5, color, true),
    ),
    style(
      "Heading2",
      "heading 2",
      `<w:keepNext/><w:keepLines/>${tab}<w:spacing w:before="140" w:after="0"/><w:outlineLvl w:val="1"/>`,
      letters(size + 1, "1B1B1F", true),
    ),
    style("Place", "Place", '<w:spacing w:after="40"/>', letters(size, color)),
    style("Entry", "Entry", `${tab}<w:spacing w:before="60" w:after="20"/>`, "", "Entry"),
    style(
      "ListBullet",
      "List Bullet",
      '<w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:after="20"/><w:contextualSpacing/>',
      "",
      "ListBullet",
    ),
    style("Footer", "footer", '<w:jc w:val="center"/>', letters(16, "5B6B6A"), "Footer"),
  ].join("")}</w:styles>`;
}

const numbering = `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:pStyle w:val="ListBullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const types = (footer: boolean) => {
  const main = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const one = (path: string, type: string) =>
    `<Override PartName="/${path}" ContentType="${type}+xml"/>`;
  return `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[
    one("word/document.xml", `${main}.document.main`),
    one("word/styles.xml", `${main}.styles`),
    one("word/numbering.xml", `${main}.numbering`),
    footer ? one("word/footer1.xml", `${main}.footer`) : "",
    one("docProps/core.xml", "application/vnd.openxmlformats-package.core-properties"),
  ].join("")}</Types>`;
};

const relations = (list: [type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(
      ([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;

/** The Word file. `mark`: with the line of Corex Tools at the foot of each page (TOOL-22). */
export function cvWord(cv: Cv, mark: boolean, made: Date): Uint8Array<ArrayBuffer> {
  const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const stamp = made.toISOString().replace(/\.\d+Z$/, "Z");
  const name = cv.name.trim();
  const files = [
    { name: "[Content_Types].xml", text: types(mark) },
    {
      name: "_rels/.rels",
      text: relations([
        [`${office}/officeDocument`, "word/document.xml"],
        [
          "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
          "docProps/core.xml",
        ],
      ]),
    },
    {
      name: "word/document.xml",
      text: `${HEAD}<w:document ${W} xmlns:r="${office}"><w:body>${body(cv)}<w:sectPr>${
        mark ? '<w:footerReference w:type="default" r:id="rId3"/>' : ""
      }<w:pgSz w:w="${WIDTH}" w:h="${HEIGHT}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      text: relations([
        [`${office}/styles`, "styles.xml"],
        [`${office}/numbering`, "numbering.xml"],
        ...(mark ? [[`${office}/footer`, "footer1.xml"] as [string, string]] : []),
      ]),
    },
    { name: "word/styles.xml", text: styles(cv) },
    { name: "word/numbering.xml", text: numbering },
    ...(mark
      ? [
          {
            name: "word/footer1.xml",
            text: `${HEAD}<w:ftr ${W}>${paragraph("Footer", [tools.madeWith])}</w:ftr>`,
          },
        ]
      : []),
    {
      name: "docProps/core.xml",
      text: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${safe(`CV of ${name}`)}</dc:title><dc:creator>${safe(name)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`,
    },
  ];
  return zip(files, made);
}
