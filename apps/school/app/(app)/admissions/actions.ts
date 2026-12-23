"use server";

import type { FormState } from "@corex/product/form-state";
import { personName, todayIso } from "@corex/product/format";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import {
  applyStep,
  type Draft,
  firstUnfinished,
  readDraft,
  STEP_LABEL,
  STEPS,
  stepErrors,
} from "@/lib/admission";
import { requireEdition } from "@/lib/edition";
import { getSettings } from "@/lib/org";
import { type Child, childrenOf, searchWords } from "@/lib/people";
import { rows } from "@/lib/queries";
import { REGISTRAR } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";

const GONE = "This admission was already finished or removed.";
const FINISHED = "This admission is already finished. Start a new one to admit another student.";

async function loadDraft(db: SchoolDb, id: string): Promise<Draft | null> {
  const row = must(await db.from("admission_drafts").select("data").eq("id", id).maybeSingle());
  return row ? readDraft(row.data) : null;
}

const stepSchema = z.looseObject({
  draft_id: uuid(),
  is_new: z.string().optional(),
  step: z.enum(STEPS),
  /** `close` keeps what is there without checking it, to finish another day. */
  mode: z.enum(["next", "close"]),
});

/** Saves one step of an admission and moves on, or closes it to continue later. */
export async function saveAdmissionStep(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  requireEdition("highschool");
  let next = "";
  const result = await runAction(
    formData,
    { roles: REGISTRAR, schema: stepSchema },
    async (d, { supabase }) => {
      const stored = await loadDraft(supabase, d.draft_id);
      if (!stored && d.is_new !== "yes") throw new ActionError(GONE);
      // The student gets the draft's id. The browser's Back button can bring back the first
      // step of a finished admission; a brother or sister typed into it would be lost.
      if (
        !stored &&
        must(await supabase.from("students").select("id").eq("id", d.draft_id).limit(1)).length > 0
      )
        throw new ActionError(FINISHED);
      const draft = applyStep(stored ?? { student: {}, guardians: [], papers: [] }, d.step, d);
      const at = STEPS.indexOf(d.step);
      if (d.mode === "next") {
        const fieldErrors = stepErrors(draft, d.step, todayIso((await getSettings()).timezone));
        if (Object.keys(fieldErrors).length > 0)
          return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
      }
      must(
        await supabase.from("admission_drafts").upsert({
          id: d.draft_id,
          data: draft,
          step: d.mode === "next" ? Math.min(at + 2, STEPS.length) : at + 1,
          updated_at: new Date().toISOString(),
        }),
      );
      next =
        d.mode === "next"
          ? `/admissions/${d.draft_id}?step=${STEPS[at + 1] ?? "review"}`
          : "/admissions";
    },
  );
  if (result.status === "success" && next) {
    revalidatePath("/admissions", "layout");
    redirect(next);
  }
  return result;
}

const admitSchema = z.object({ draft_id: uuid(), confirm_duplicate: z.string().optional() });

/** The last step: checks everything again and admits the student in one database call. */
export async function finishAdmission(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  requireEdition("highschool");
  let studentId = "";
  const result = await runAction(
    formData,
    { roles: REGISTRAR, schema: admitSchema },
    async (d, { supabase }) => {
      // The student gets the draft's id, so pressing the button twice admits once.
      const draft = await loadDraft(supabase, d.draft_id);
      if (!draft) {
        const known = must(
          await supabase.from("students").select("id").eq("id", d.draft_id).maybeSingle(),
        );
        if (!known) throw new ActionError(GONE);
        studentId = known.id;
        return;
      }
      const unfinished = firstUnfinished(draft, todayIso((await getSettings()).timezone));
      if (unfinished || !draft.section_id)
        throw new ActionError(
          `"${STEP_LABEL[unfinished ?? "class"]}" is not finished yet. Go back to it first.`,
        );
      const same = await sameStudents(supabase, draft);
      if (same.length > 0 && d.confirm_duplicate !== "yes")
        return {
          status: "error",
          message: "Another student has this name and birth date. Confirm that this is a new one.",
        };
      studentId = must(
        await supabase.rpc("admit_with_guardians", {
          p_student: { ...draft.student, id: d.draft_id },
          p_section_id: draft.section_id,
          p_guardians: draft.guardians.map((g, i) => ({
            ...(g.id ? { id: g.id } : g),
            is_primary: i === 0,
          })),
          p_papers: draft.papers,
          p_draft_id: d.draft_id,
        }),
      );
    },
  );
  if (result.status === "success" && studentId) {
    revalidatePath("/", "layout");
    redirect(`/students/${studentId}?admitted=1`);
  }
  return result;
}

export async function discardAdmission(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: REGISTRAR,
      schema: z.object({ draft_id: uuid() }),
      revalidate: ["/admissions"],
    },
    async (d, { supabase }) => {
      must(await supabase.from("admission_drafts").delete().eq("id", d.draft_id));
      return "Admission removed.";
    },
  );
}

export type SameStudent = { id: string; name: string; number: string };

/** Students with the same name and date of birth (SCH-01). */
async function sameStudents(db: SchoolDb, draft: Draft): Promise<SameStudent[]> {
  const { first_name, last_name, date_of_birth } = draft.student;
  if (!first_name || !last_name || !date_of_birth) return [];
  const found = rows(
    await db.rpc("find_possible_duplicates", {
      p_first_name: first_name,
      p_last_name: last_name,
      p_date_of_birth: date_of_birth,
    }),
  );
  return found.map((s) => ({ id: s.id, name: personName(s), number: s.student_number }));
}

export type KnownGuardian = {
  id: string;
  first_name: string;
  last_name: string;
  relationship: string | null;
  phone: string | null;
  children: Child[];
};

/** Finds parents the school already knows, for a brother or sister of their child. */
export async function findGuardians(text: string): Promise<KnownGuardian[]> {
  const { supabase, member } = await getSession();
  const words = searchWords(text);
  if (!memberHas(member, REGISTRAR) || words.join("").length < 2) return [];
  let query = supabase
    .from("guardian_directory")
    .select("id, first_name, last_name, relationship, phone, children");
  for (const w of words) query = query.like("search_text", `%${w}%`);
  const found = rows(await query.order("last_name").order("first_name").order("id").limit(6));
  return found.flatMap((g) =>
    g.id && g.first_name && g.last_name
      ? [
          {
            id: g.id,
            first_name: g.first_name,
            last_name: g.last_name,
            relationship: g.relationship,
            phone: g.phone,
            children: childrenOf(g.children),
          },
        ]
      : [],
  );
}
