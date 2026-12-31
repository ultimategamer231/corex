import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ProjectForm } from "@/components/projects/project-form";
import { requirePartPage } from "@/lib/part-page";
import { partState } from "@/lib/parts";
import { loadProject, projectForm } from "@/lib/projects";
import { words } from "@/words";

const W = words.projects;
export const metadata: Metadata = { title: W.edit };
type Props = { params: Promise<{ id: string }> };

export default async function EditProjectPage({ params }: Props) {
  const { supabase, office } = await requirePartPage("projects");
  if (!office) notFound();
  const project = await loadProject(supabase, (await params).id);
  const [form, hours] = await Promise.all([projectForm(supabase, project), partState("hours")]);
  return (
    <>
      <PageHeader title={W.edit} back={{ href: `/projects/${project.id}`, label: project.name }} />
      <ProjectForm {...form} id={project.id} hours={hours === "on"} editing />
    </>
  );
}
