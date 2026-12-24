import type { MetadataRoute } from "next";
import { legalOrder } from "@/content/legal";
import { productOrder } from "@/content/products";
import { serviceOrder } from "@/content/services";
import { hub } from "@/content/hub/copy";
import { hubTools } from "@/lib/hub/catalog";
import { siteUrl } from "@/lib/seo";
import { allWork } from "@/lib/work";

// Draft use cases are left out (master prompt, SEO).
export const revalidate = 120;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const published = allWork(false);
  const paths = [
    "/",
    "/software",
    ...productOrder.map((p) => `/software/${p}`),
    "/software/on-request",
    ...serviceOrder.map((s) => `/services/${s}`),
    ...(published.length > 0 ? ["/work", ...published.map((w) => `/work/${w.slug}`)] : []),
    "/pricing",
    "/about",
    "/contact",
    ...legalOrder.map((doc) => `/legal/${doc}`),
  ];
  const lastModified = new Date();
  // Each tool of the Business Hub has its own date: the day it was last changed.
  const tools = await hubTools();
  const newest = tools.reduce(
    (latest, tool) => (tool.updated > latest ? tool.updated : latest),
    "",
  );
  const priority = (path: string) =>
    path === "/"
      ? 1
      : path.startsWith("/software") || path === "/pricing"
        ? 0.9
        : path.startsWith("/legal")
          ? 0.3
          : 0.7;
  return [
    ...paths.map((path) => ({ path, lastModified })),
    { path: hub.path, lastModified: newest || lastModified },
    ...tools.map((tool) => ({ path: `${hub.path}/${tool.slug}`, lastModified: tool.updated })),
  ].map((page) => ({
    url: `${base}${page.path}`,
    lastModified: page.lastModified,
    changeFrequency: "monthly",
    priority: priority(page.path),
  }));
}
