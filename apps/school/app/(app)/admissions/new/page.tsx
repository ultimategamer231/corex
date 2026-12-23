import type { Metadata } from "next";
import { requireEdition } from "@/lib/edition";
import { REGISTRAR } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { Admission } from "../admission";

export const metadata: Metadata = { title: "Admit a student" };

/** The first step. The draft is stored when the step is saved, not when the page opens. */
export default async function NewAdmissionPage() {
  const { supabase } = await requireRoles(REGISTRAR);
  requireEdition("highschool");
  return (
    <Admission
      db={supabase}
      id={crypto.randomUUID()}
      draft={{ student: {}, guardians: [], papers: [] }}
      step="student"
      isNew
    />
  );
}
