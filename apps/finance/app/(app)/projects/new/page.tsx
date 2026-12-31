import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ProjectForm } from "@/components/projects/project-form";
import { requirePartPage } from "@/lib/part-page";
import { partState } from "@/lib/parts";
import { projectForm } from "@/lib/projects";
import { words } from "@/words";

const W = words.projects;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ customer?: string }> };

export default async function NewProjectPage({ searchParams }: Props) {
  const { supabase, office } = await requirePartPage("projects");
  if (!office) notFound();
  const { customer } = await searchParams;
  const [form, hours] = await Promise.all([
    projectForm(supabase, undefined, customer),
    partState("hours"),
  ]);
  return (
    <>
      <PageHeader title={W.add} back={{ href: "/projects", label: W.title }} />
      <ProjectForm {...form} id={crypto.randomUUID()} hours={hours === "on"} />
    </>
  );
}
