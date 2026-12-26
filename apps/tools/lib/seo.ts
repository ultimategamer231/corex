// What search engines and WhatsApp read: titles, descriptions, share pictures and the
// structured data of schema.org.
import type { Metadata } from "next";
import { about, aboutJobs } from "@/content/about";
import { pdfJobs, type PdfJobId } from "@/content/pdf";
import { type ToolId, toolList, tools } from "@/content/tools";
import { siteUrl, website } from "./site";

/** The pictures of app/share: the front page and one for each tool. */
export type SharePicture = "home" | ToolId;

export function pageMetadata({
  title,
  description,
  path,
  picture = "home",
  whole = false,
}: {
  title: string;
  description: string;
  path: string;
  picture?: SharePicture;
  /** The title stands alone, without " | Corex Tools". */
  whole?: boolean;
}): Metadata {
  const url = `${siteUrl()}${path === "/" ? "" : path}`;
  const image = { url: `/share/${picture}.png`, width: 1200, height: 630, alt: title };
  return {
    title: whole ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: tools.name,
      type: "website",
      locale: "en_LR",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

const pathOf = (tool: ToolId) => toolList.find(({ id }) => id === tool)?.path ?? "/";

export function toolMetadata(tool: ToolId): Metadata {
  const { title, description } = about[tool];
  return pageMetadata({ title, description, path: pathOf(tool), picture: tool });
}

export function jobMetadata(job: PdfJobId): Metadata {
  const { title, description } = aboutJobs[job];
  return pageMetadata({ title, description, path: pdfJobs[job].path, picture: "pdf" });
}

/** Every page that search engines may show, for the sitemap. */
export const publicPages: string[] = [
  "/",
  ...toolList.map(({ path }) => path),
  ...Object.values(pdfJobs).map(({ path }) => path),
  "/privacy",
];

type Schema = Record<string, unknown>;

const maker = () => ({
  "@type": "Organization",
  "@id": `${website.home}/#organization`,
  name: tools.company,
  url: website.home,
});

/** The front page: whose website this is, and its tools. */
export function homeSchema(): Schema {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl()}/#website`,
        name: tools.name,
        url: siteUrl(),
        description: tools.description,
        publisher: maker(),
      },
      {
        "@type": "ItemList",
        itemListElement: toolList.map(({ name, path }, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name,
          url: `${siteUrl()}${path}`,
        })),
      },
    ],
  };
}

/** One tool: what it is, that it is free, its place in the website, its questions. */
export function toolSchema(tool: ToolId, job?: PdfJobId): Schema {
  const base = siteUrl();
  const words = job ? aboutJobs[job] : about[tool];
  const path = job ? pdfJobs[job].path : pathOf(tool);
  const name = toolList.find(({ id }) => id === tool)?.name ?? "";
  const questions = job ? [] : about[tool].questions;
  const trail = [
    { name: tools.name, path: "" },
    { name, path: pathOf(tool) },
    ...(job ? [{ name: pdfJobs[job].name, path }] : []),
  ];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${base}${path}#tool`,
        name: words.title,
        description: words.description,
        url: `${base}${path}`,
        image: `${base}/share/${tool}.png`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Any",
        browserRequirements: "Needs JavaScript",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        publisher: maker(),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: trail.map((step, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: step.name,
          item: `${base}${step.path}`,
        })),
      },
      ...(questions.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: questions.map(({ q, a }) => ({
                "@type": "Question",
                name: q,
                acceptedAnswer: { "@type": "Answer", text: a },
              })),
            },
          ]
        : []),
    ],
  };
}
