import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { readDraft, STEPS } from "@/lib/admission";
import { requireEdition } from "@/lib/edition";
import { rows } from "@/lib/queries";
import { REGISTRAR } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { Admission } from "../admission";

export const metadata: Metadata = { title: "Admit a student" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> };

export default async function AdmissionPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(REGISTRAR);
  requireEdition("highschool");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const row = await supabase
    .from("admission_drafts")
    .select("data, step")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  // Finished or removed, for example with the back button after admitting.
  if (!row) redirect("/admissions");
  const wanted = (await searchParams).step;
  const step = STEPS.find((s) => s === wanted) ?? STEPS[row.step - 1] ?? "student";
  return <Admission db={supabase} id={id} draft={readDraft(row.data)} step={step} />;
}
