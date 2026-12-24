import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileToolPage } from "@/components/hub/file-tool";
import { hubStoreFromEnv } from "@/lib/hub/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ token: string }> };

/** "See the page" in Corex Admin: a tool as it is now, before it is published. */
export default async function PreviewPage({ params }: Props) {
  const tool = await hubStoreFromEnv().preview((await params).token);
  if (!tool) notFound();
  return <FileToolPage tool={tool} preview />;
}
