// The pictures of the front page are made by the tools themselves, from invented people.
// This test finds out when a look has changed and its picture has not. Make them again with
// UPDATE_ART=1 pnpm --filter @corex/tools exec vitest run lib/art.test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import type { Page, Picture } from "./draw/page";
import { pageToSvg } from "./draw/svg";
import { fontsFromDisk } from "./draw/testing";
import { letterReport } from "./draw/text";
import { emptyInvoice, type Paper } from "./invoice/draft";
import { paperDraw } from "./invoice/looks";
import { usualInvoice } from "./invoice/samples";
import type { CodeLook } from "./qr/code";
import { qrDraft } from "./qr/draft";
import { codeOnly, qrPicture } from "./qr/picture";
import { posterTexts } from "./qr/poster-words";
import { posterPage } from "./qr/posters";

beforeAll(fontsFromDisk);

const bowl = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#14532D"/><path d="M8 21h24a12 12 0 0 1-24 0z" fill="#fff"/><path d="M20 19c-5-3-5-8 0-12 5 4 5 9 0 12z" fill="#8FD19E"/></svg>`;
const bowlData = `data:image/svg+xml;base64,${Buffer.from(bowl).toString("base64")}`;
const logo: Picture = { width: 40, height: 40, source: null as unknown as CanvasImageSource };

const chat = { ...qrDraft(undefined), kind: "whatsapp" as const, number: "0770 000 123" };
const look = (over: Partial<CodeLook>): CodeLook => ({
  text: "https://wa.me/231770000123",
  color: "#14532d",
  ground: "#ffffff",
  logo,
  logoSize: "medium",
  ...over,
});
const texts = { ...posterTexts(chat), business: "Palava Corner" };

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

const art: Record<string, () => { page: Page; images: number }> = {
  "poster-framed": () => ({
    page: posterPage({ look: "framed", code: look({}), photo: null, texts }, false, letterReport()),
    images: 2,
  }),
  "poster-steps": () => ({
    page: posterPage(
      {
        look: "steps",
        code: look({ color: "#1f3a5f" }),
        photo: null,
        texts: { ...texts, words: "Order on WhatsApp" },
      },
      false,
      letterReport(),
    ),
    images: 2,
  }),
  invoice: () => ({
    page: must(paperDraw(shortInvoice, null, false)(letterReport())[0]),
    images: 0,
  }),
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
    );
    const file = join(process.cwd(), "content/art", `${name}.svg`);
    if (process.env.UPDATE_ART) writeFileSync(file, svg);
    expect(readFileSync(file, "utf8")).toBe(svg);
  });
