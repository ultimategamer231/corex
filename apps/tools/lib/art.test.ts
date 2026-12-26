// The pictures of the front page are made by the tools themselves, from invented people.
// This test finds out when a look has changed and its picture has not. Make them again with
// UPDATE_ART=1 pnpm --filter @corex/tools exec vitest run lib/art.test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import type { CvLook } from "@/content/cv-steps";
import type { Cv } from "./cv/draft";
import { cvDraw } from "./cv/looks";
import { james, mary } from "./cv/samples";
import type { Page, Picture } from "./draw/page";
import { pageToSvg } from "./draw/svg";
import { fontsFromDisk } from "./draw/testing";
import { letterReport } from "./draw/text";
import { emptyInvoice, type Paper } from "./invoice/draft";
import { paperDraw } from "./invoice/looks";
import { usualInvoice } from "./invoice/samples";
import type { CodeLook } from "./qr/code";
import { codeOnly, qrPicture } from "./qr/picture";

beforeAll(fontsFromDisk);

const bowl = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#14532D"/><path d="M8 21h24a12 12 0 0 1-24 0z" fill="#fff"/><path d="M20 19c-5-3-5-8 0-12 5 4 5 9 0 12z" fill="#8FD19E"/></svg>`;
const bowlData = `data:image/svg+xml;base64,${Buffer.from(bowl).toString("base64")}`;
const logo: Picture = { width: 40, height: 40, source: null as unknown as CanvasImageSource };

const look = (over: Partial<CodeLook>): CodeLook => ({
  text: "https://wa.me/231770000123",
  color: "#14532d",
  ground: "#ffffff",
  logo,
  logoSize: "medium",
  ...over,
});

// Shown small on the front page, so with few words: every letter is a drawing in the file.
const shortInvoice: Paper = {
  ...usualInvoice,
  business: { ...usualInvoice.business, address: "", email: "" },
  content: {
    ...emptyInvoice(),
    number: "0024",
    date: "2026-12-28",
    customer: usualInvoice.content.customer,
    items: usualInvoice.content.items.slice(0, 2),
  },
};
const must = (page: Page | undefined): Page => {
  if (!page) throw new Error("no page");
  return page;
};

/** Only the first lines of a CV are seen on the front page. */
const cvPage = (cv: Cv, look: CvLook) => {
  const few = (list: string) => list.split("\n").slice(0, 3).join("\n");
  const short = {
    ...cv,
    skills: few(cv.skills),
    work: cv.work.slice(0, 2).map((job) => ({ ...job, did: few(job.did) })),
  };
  return must(cvDraw({ ...short, style: { ...cv.style, look } }, null, false)(letterReport())[0]);
};

const art: Record<string, () => { page: Page; images: number }> = {
  invoice: () => ({
    page: must(paperDraw(shortInvoice, null, false)(letterReport())[0]),
    images: 0,
  }),
  "cv-modern": () => ({ page: cvPage(mary, "modern"), images: 0 }),
  "cv-student": () => ({ page: cvPage(james, "student"), images: 0 }),
  "qr-picture": () => ({
    page: qrPicture(look({}), "Scan to chat with us", false, letterReport()),
    images: 1,
  }),
  "qr-code": () => ({
    page: codeOnly(
      look({ text: "https://tools.corexlr.com/", color: "#0f1f1e", logo: null }),
      letterReport(),
    ),
    images: 0,
  }),
};

for (const [name, make] of Object.entries(art))
  it(`the picture ${name} shows what the tool makes today`, () => {
    const { page, images } = make();
    const svg = pageToSvg(
      page,
      "",
      Array.from({ length: images }, () => bowlData),
      true,
    );
    const file = join(process.cwd(), "content/art", `${name}.svg`);
    if (process.env.UPDATE_ART) writeFileSync(file, svg);
    expect(readFileSync(file, "utf8")).toBe(svg);
  });
