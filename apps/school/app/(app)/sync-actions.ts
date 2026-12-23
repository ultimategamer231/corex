"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import { product } from "@/lib/product";
import { REGISTRAR, TEACHING } from "@/lib/roles";
import {
  collegeScoreRows,
  hsScoreRows,
  hsScoresSchema,
  registerEntries,
  registerSchema,
  scoresSchema,
} from "@/lib/schemas";

/** The rows of a sheet; a sheet that cannot be read is an error next to the record. */
function rowsOf<T>(build: () => T): T {
  try {
    return build();
  } catch (error) {
    throw new SyncError(error instanceof Error ? error.message : "Some values are not valid.");
  }
}

/**
 * Stores one register or score sheet saved on a device while offline (SPEC.md 10.2).
 * Offline only creates: rows already stored, and scores a student already has, are left
 * as they are (OFF-02, SPEC.md 10.1).
 */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(form, ({ supabase, member, allowed, parse, stored }) => ({
    attendance: async ({ payload }) => {
      allowed([...TEACHING, ...REGISTRAR]);
      const d = parse(registerSchema, payload);
      const settings = await getSettings();
      if (d.date > todayIso(settings.timezone)) {
        throw new SyncError("Attendance cannot be recorded for a future date.");
      }
      const entries = rowsOf(() => registerEntries(d)).map((r) => ({
        ...r,
        date: d.date,
        class_ref_type: d.class_ref_type,
        class_ref_id: d.class_id,
        recorded_by: member.userId,
      }));
      return stored(
        await supabase
          .from("attendance")
          .upsert(entries, {
            onConflict: "date,student_id,class_ref_type,class_ref_id",
            ignoreDuplicates: true,
          })
          .select("id"),
      );
    },
    assessment_scores: async ({ payload }) => {
      allowed(TEACHING);
      const d = parse(scoresSchema, payload);
      const rows = rowsOf(() => collegeScoreRows(d)).map((r) => ({
        ...r,
        entered_by: member.userId,
      }));
      return stored(
        await supabase
          .from("assessment_scores")
          .upsert(rows, { onConflict: "assessment_id,student_id", ignoreDuplicates: true })
          .select("id"),
      );
    },
    period_scores: async ({ payload }) => {
      allowed(["teacher"]);
      const d = parse(hsScoresSchema, payload);
      const rows = rowsOf(() => hsScoreRows(d)).inserts.map((r) => ({
        ...r,
        section_subject_id: d.section_subject_id,
        marking_period_id: d.marking_period_id,
        entered_by: member.userId,
      }));
      if (rows.length === 0) return "exists";
      return stored(
        await supabase
          .from("period_scores")
          .upsert(rows, { onConflict: "id", ignoreDuplicates: true })
          .select("id"),
      );
    },
  }));
}
