import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { SharedForm } from "@/components/shared-costs/shared-form";
import { getBusiness } from "@/lib/business";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.shared;
export const metadata: Metadata = { title: W.add };

export default async function NewSharedPage() {
  const { supabase, office } = await requirePartPage("projects");
  if (!office) notFound();
  const [{ projects }, { country }, { timezone }] = await Promise.all([
    loadLabels(supabase),
    getBusiness(),
    getSettings(),
  ]);
  return (
    <>
      <PageHeader
        title={W.add}
        description={W.about}
        back={{ href: "/projects/shared", label: W.title }}
      />
      <SharedForm
        id={crypto.randomUUID()}
        name=""
        note=""
        from={`${todayIso(timezone).slice(0, 7)}-01`}
        parts={[
          { project: projects[0]?.id ?? null, share: "" },
          { project: projects[0] ? null : "", share: "" },
        ]}
        projects={projects.map(({ id, name }) => ({ id, name }))}
        country={country}
      />
    </>
  );
}
