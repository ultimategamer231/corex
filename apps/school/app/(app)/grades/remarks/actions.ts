"use server";

import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { remarkChanges } from "@/lib/remarks";

const schema = z.looseObject({ section_id: uuid("a class"), term_id: uuid("a semester") });

/**
 * Saves the remarks that changed: the Principal's own, or the class teacher's for their
 * class. The database decides whose class it is.
 */
export async function saveRemarks(_p: FormState, formData: FormData): Promise<FormState> {
  const options = { roles: ["teacher", "principal"] as const, schema, revalidate: ["/grades"] };
  return runAction(formData, options, async (d, { supabase, member }) => {
    const author = member.roles.includes("principal") ? "principal" : "class_teacher";
    const now = must(
      await supabase.rpc("class_report", { p_section: d.section_id, p_term: d.term_id }),
    );
    const { changed, emptied } = remarkChanges(
      d,
      new Map(
        now.map((s) => [
          s.student_id,
          author === "principal" ? s.principal_remark : s.class_teacher_remark,
        ]),
      ),
    );
    if (emptied > 0)
      throw new ActionError("A saved remark can be changed, but not left empty. Write new words.");
    if (changed.length === 0) return "Nothing changed.";
    must(
      await supabase.from("report_remarks").upsert(
        changed.map((c) => ({
          student_id: c.student,
          term_id: d.term_id,
          author,
          remark: c.remark,
          written_by: member.userId,
        })),
        { onConflict: "student_id,term_id,author" },
      ),
    );
    return changed.length === 1 ? "1 remark saved." : `${changed.length} remarks saved.`;
  });
}
