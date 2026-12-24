import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { FileToolPage } from "@/components/hub/file-tool";
import { NextTools } from "@/components/hub/next-tools";
import { JsonLd } from "@/components/json-ld";
import { fileCopy } from "@/content/hub/files";
import { fileTools, hubTools } from "@/lib/hub/catalog";
import { priceLabel } from "@/lib/hub/price";
import type { HubFileTool } from "@/lib/hub/types";
import { pageMetadata } from "@/lib/seo";
import { fileToolSchema } from "@/lib/structured-data";

type Props = { params: Promise<{ slug: string }> };

/** Pages of files published before the build; later ones are made on their first visit. */
export async function generateStaticParams() {
  return (await fileTools()).map(({ slug }) => ({ slug }));
}

const load = cache(async (slug: string): Promise<HubFileTool> => {
  const tool = (await fileTools()).find((t) => t.slug === slug);
  if (!tool) notFound();
  return tool;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = await load((await params).slug);
  const kind = tool.type === "handbook" ? "handbook" : "Excel template";
  return pageMetadata({
    title: `${tool.title}: ${tool.priceCents === 0 ? `free ${kind}` : `${kind}, ${priceLabel(tool.priceCents)}`}`,
    description: `${tool.line} ${tool.description}`.slice(0, 160),
    path: `/hub/${tool.slug}`,
  });
}

/** Up to three others: first what helps with the same job, then the calculators. */
async function nextSlugs(tool: HubFileTool): Promise<string[]> {
  const others = (await hubTools()).filter((t) => t.slug !== tool.slug);
  const sameJob = others.filter((t) => tool.job !== null && t.job === tool.job);
  const rest = others.filter((t) => !sameJob.includes(t) && t.type === "calculator");
  return [...sameJob, ...rest].slice(0, 3).map((t) => t.slug);
}

export default async function FilePage({ params }: Props) {
  const tool = await load((await params).slug);
  return (
    <>
      <JsonLd data={fileToolSchema(tool)} />
      <FileToolPage tool={tool} />
      <NextTools title={fileCopy.next} slugs={await nextSlugs(tool)} />
    </>
  );
}
