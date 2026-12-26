import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { about, aboutJobs } from "@/content/about";
import { type PdfJobId, pdfJobs, pdfList } from "@/content/pdf";
import { toolList, tools } from "@/content/tools";
import { LIMITS } from "./pdf/limits";
import { homeSchema, publicPages, toolMetadata, toolSchema } from "./seo";

const all = [...Object.values(about), ...Object.values(aboutJobs)];

describe("what search engines read", () => {
  it("has a title and a description for every page, each different and not cut off", () => {
    for (const { title, description, steps } of all) {
      expect(`${title} | ${tools.name}`.length, title).toBeLessThanOrEqual(60);
      expect(description.length, description).toBeLessThanOrEqual(160);
      expect(description.length, description).toBeGreaterThan(100);
      expect(steps).toHaveLength(3);
    }
    expect(new Set(all.map(({ title }) => title)).size).toBe(9);
    expect(new Set(all.map(({ description }) => description)).size).toBe(9);
    expect(tools.title.length).toBeLessThanOrEqual(70);
  });

  it("answers three or four questions for each tool", () => {
    for (const { questions } of Object.values(about)) {
      expect(questions.length).toBeGreaterThanOrEqual(3);
      expect(questions.length).toBeLessThanOrEqual(4);
      for (const { q } of questions) expect(q).toMatch(/\?$/);
    }
  });

  it("says the limits as they are", () => {
    const words = JSON.stringify(about.pdf);
    expect(words).toContain(`${LIMITS.bytes / 1024 / 1024} MB`);
    expect(words).toContain(`${LIMITS.pages} pages`);
    expect(words).toContain(`${LIMITS.photos} photos`);
  });

  it("lists every page that may be found, and none of a person", () => {
    const list = sitemap().map(({ url }) => new URL(url).pathname);
    expect(list).toEqual([...publicPages]);
    for (const path of list)
      expect(
        ["", "(tools)"].some((group) =>
          existsSync(join(process.cwd(), "app", group, path, "page.tsx")),
        ),
        path,
      ).toBe(true);
    expect(list.join()).not.toMatch(/account|stop|offline|api/);
    expect(robots()).toMatchObject({ sitemap: "https://tools.corexlr.com/sitemap.xml" });
  });

  it("gives whole addresses and the words of the page in the structured data", () => {
    const addresses = (data: unknown) =>
      [...JSON.stringify(data).matchAll(/"(?:url|item|image|@id)":"([^"]*)"/g)].map((m) => m[1]);
    for (const { id } of toolList) {
      const data = toolSchema(id);
      for (const address of addresses(data)) expect(address).toMatch(/^https:\/\//);
      for (const { q, a } of about[id].questions) {
        expect(JSON.stringify(data)).toContain(JSON.stringify(q));
        expect(JSON.stringify(data)).toContain(JSON.stringify(a));
      }
    }
    for (const job of pdfList as PdfJobId[])
      expect(JSON.stringify(toolSchema("pdf", job))).toContain(pdfJobs[job].path);
    for (const address of addresses(homeSchema())) expect(address).toMatch(/^https:\/\//);
    expect(toolMetadata("cv")).toMatchObject({
      alternates: { canonical: "https://tools.corexlr.com/cv" },
      openGraph: { images: [{ url: "/share/cv.png", width: 1200, height: 630 }] },
    });
  });
});
