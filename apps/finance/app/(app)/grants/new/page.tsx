import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GrantForm } from "@/components/grants/grant-form";
import { PageHeader } from "@/components/page-head";
import { grantForm } from "@/lib/grants";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.add };

export default async function NewGrantPage() {
  const { supabase, office } = await requirePartPage("grants");
  if (!office) notFound();
  return (
    <>
      <PageHeader title={W.add} back={{ href: "/grants", label: W.title }} />
      <GrantForm {...await grantForm(supabase)} id={crypto.randomUUID()} />
    </>
  );
}
