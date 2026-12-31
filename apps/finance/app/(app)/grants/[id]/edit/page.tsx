import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GrantForm } from "@/components/grants/grant-form";
import { PageHeader } from "@/components/page-head";
import { grantForm, loadGrant } from "@/lib/grants";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.edit };
type Props = { params: Promise<{ id: string }> };

export default async function EditGrantPage({ params }: Props) {
  const { supabase, office } = await requirePartPage("grants");
  if (!office) notFound();
  const grant = await loadGrant(supabase, (await params).id);
  if (grant.state === "done") redirect(`/grants/${grant.id}`);
  return (
    <>
      <PageHeader title={W.edit} back={{ href: `/grants/${grant.id}`, label: grant.name }} />
      <GrantForm {...await grantForm(supabase, grant)} id={grant.id} />
    </>
  );
}
