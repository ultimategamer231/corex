"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, optionalText, requiredText, runAction, uuid } from "@/lib/action";
import type { FormState } from "@corex/product/form-state";
import { personName } from "@corex/product/format";
import { PAPER_KEYS } from "@/lib/admission";
import { requireEdition } from "@/lib/edition";
import { schoolEnv } from "@/lib/env";
import { removeStudentPhoto, saveStudentPhoto } from "@/lib/photo";
import { REGISTRAR } from "@/lib/roles";
import type { SchoolDb } from "@/lib/supabase";
import { createMemberUser } from "@/lib/action";

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date");
const optionalEmail = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : null))
  .refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email address");
const sex = z
  .string()
  .optional()
  .transform((v) => (v === "female" || v === "male" ? v : null));

const personFields = {
  first_name: requiredText("the first name", 80),
  middle_name: optionalText,
  last_name: requiredText("the last name", 80),
  sex,
  date_of_birth: optionalDate,
  phone: optionalText,
  email: optionalEmail,
  address: optionalText,
};

const admissionSchema = z.object({
  ...personFields,
  program_id: uuid("a program"),
  start_term_id: uuid("the start term"),
  guardian_first_name: optionalText,
  guardian_last_name: optionalText,
  guardian_relationship: optionalText,
  guardian_phone: optionalText,
  confirm_duplicate: z.string().optional(),
});

/**
 * College admission: student, optional guardian and program (SPEC.md 7.5). The High
 * School admits in steps (../admissions/actions.ts).
 */
export async function admitStudent(_previous: FormState, formData: FormData): Promise<FormState> {
  requireEdition("college");
  let newId = "";
  const result = await runAction(
    formData,
    { roles: REGISTRAR, schema: admissionSchema },
    async (d, { supabase }) => {
      // Likely duplicate: same name and date of birth (SCH-01). Saving needs a confirmation.
      const duplicates = must(
        await supabase.rpc("find_possible_duplicates", {
          p_first_name: d.first_name,
          p_last_name: d.last_name,
          // Null matches students without a date of birth (the generated type says string).
          p_date_of_birth: d.date_of_birth as string,
        }),
      );
      if (duplicates.length > 0 && d.confirm_duplicate !== "yes") {
        return {
          status: "error",
          message: `A student with this name and date of birth already exists: ${duplicates
            .map((s) => `${personName(s)} (${s.student_number})`)
            .join(", ")}. Check it is not the same person, then confirm below.`,
          data: { duplicates: duplicates.map((s) => s.student_number).join(", ") },
        };
      }
      if ((d.guardian_first_name === null) !== (d.guardian_last_name === null)) {
        return {
          status: "error",
          fieldErrors: { guardian_last_name: "Enter both names of the guardian, or neither" },
        };
      }
      // One database call, so a failure halfway leaves nothing behind (0004_admission.sql).
      newId = must(
        await supabase.rpc("admit_student", {
          p_first_name: d.first_name,
          p_middle_name: d.middle_name ?? undefined,
          p_last_name: d.last_name,
          p_sex: d.sex ?? undefined,
          p_date_of_birth: d.date_of_birth ?? undefined,
          p_phone: d.phone ?? undefined,
          p_email: d.email ?? undefined,
          p_address: d.address ?? undefined,
          p_program_id: d.program_id,
          p_start_term_id: d.start_term_id,
          p_guardian_first_name: d.guardian_first_name ?? undefined,
          p_guardian_last_name: d.guardian_last_name ?? undefined,
          p_guardian_relationship: d.guardian_relationship ?? undefined,
          p_guardian_phone: d.guardian_phone ?? undefined,
        }),
      );
    },
  );
  if (result.status === "success" && newId) {
    revalidatePath("/students");
    redirect(`/students/${newId}?admitted=1`);
  }
  return result;
}

const updateSchema = z.object({
  id: uuid(),
  ...personFields,
  status: z.enum(["active", "withdrawn", "graduated", "suspended"], { error: "Choose a status" }),
});

export async function updateStudent(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: updateSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      const { id, ...fields } = d;
      must(await supabase.from("students").update(fields).eq("id", id));
      return "Student details saved.";
    },
  );
}

const phoneText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || /^[+\d][\d\s()-]{5,30}$/.test(v), "Enter a valid phone number");

const recordSchema = updateSchema.extend({
  phone: phoneText,
  nationality: optionalText,
  previous_school: optionalText,
  previous_grade: optionalText,
  emergency_name: optionalText,
  emergency_relationship: optionalText,
  emergency_phone: phoneText,
});

/** The High School's student details, with the previous school and emergency contact. */
export async function updateStudentRecord(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: recordSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      const { id, ...fields } = d;
      must(await supabase.from("students").update(fields).eq("id", id));
      return "Student details saved.";
    },
  );
}

/** Adds or replaces a student's photo. The public demo keeps none (docs/decisions.md). */
export async function changePhoto(_previous: FormState, formData: FormData): Promise<FormState> {
  requireEdition("highschool");
  return runAction(
    formData,
    {
      roles: REGISTRAR,
      schema: z.object({ student_id: uuid() }),
      revalidate: ["/students"],
    },
    async (d, { supabase, formData: raw }) => {
      if (schoolEnv().demo) throw new ActionError("Photos are not saved in the demo.");
      const photo = raw.get("photo");
      if (!(photo instanceof File) || photo.size === 0) throw new ActionError("Choose a photo.");
      await saveStudentPhoto(supabase, d.student_id, photo);
      return "Photo saved.";
    },
  );
}

export async function removePhoto(_previous: FormState, formData: FormData): Promise<FormState> {
  requireEdition("highschool");
  return runAction(
    formData,
    {
      roles: REGISTRAR,
      schema: z.object({ student_id: uuid() }),
      revalidate: ["/students"],
    },
    async (d, { supabase }) => {
      await removeStudentPhoto(supabase, d.student_id);
      return "Photo removed.";
    },
  );
}

const papersSchema = z.object({
  student_id: uuid(),
  papers: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => PAPER_KEYS.filter((p) => [v].flat().includes(p))),
});

/** Ticks which papers the school has received; a paper that stays keeps its date. */
export async function savePapers(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: papersSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      const gone = PAPER_KEYS.filter((p) => !d.papers.includes(p));
      must(
        await supabase
          .from("student_papers")
          .delete()
          .eq("student_id", d.student_id)
          .in("paper", gone),
      );
      if (d.papers.length > 0)
        must(
          await supabase.from("student_papers").upsert(
            d.papers.map((paper) => ({ student_id: d.student_id, paper })),
            { onConflict: "student_id,paper", ignoreDuplicates: true },
          ),
        );
      return "Papers saved.";
    },
  );
}

const guardianFields = {
  first_name: requiredText("the first name", 80),
  last_name: requiredText("the last name", 80),
  relationship: optionalText,
  phone: phoneText,
  whatsapp: phoneText,
  email: optionalEmail,
};
const guardianUpdateSchema = z.object({ guardian_id: uuid(), ...guardianFields });

/** Corrects a guardian's details, for all their children at once. */
export async function updateGuardian(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: REGISTRAR,
      schema: guardianUpdateSchema,
      revalidate: ["/students", "/guardians"],
    },
    async (d, { supabase }) => {
      const { guardian_id, ...fields } = d;
      must(await supabase.from("guardians").update(fields).eq("id", guardian_id));
      return "Guardian saved.";
    },
  );
}

const guardianSchema = z.object({
  student_id: uuid(),
  first_name: requiredText("the first name", 80),
  last_name: requiredText("the last name", 80),
  relationship: optionalText,
  phone: optionalText,
  whatsapp: phoneText,
  email: optionalEmail,
});

export async function addGuardian(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: guardianSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      const { student_id, ...fields } = d;
      const guardian = must(await supabase.from("guardians").insert(fields).select("id").single());
      const existing = must(
        await supabase
          .from("student_guardians")
          .select("guardian_id")
          .eq("student_id", student_id)
          .eq("is_primary", true),
      );
      must(
        await supabase
          .from("student_guardians")
          .insert({ student_id, guardian_id: guardian.id, is_primary: existing.length === 0 }),
      );
      return "Guardian added.";
    },
  );
}

const enrollSchema = z.object({
  student_id: uuid(),
  program_id: uuid("a program"),
  start_term_id: uuid("the start term"),
});

/** Enrolls in a program; an existing active enrollment is marked withdrawn first. */
export async function enrollInProgram(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: enrollSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("enroll_in_program", {
          p_student_id: d.student_id,
          p_program_id: d.program_id,
          p_start_term_id: d.start_term_id,
        }),
      );
      return "Program enrollment saved.";
    },
  );
}

const registerSchema = z.object({
  student_id: uuid(),
  offering_id: uuid("a course"),
  reason: requiredText("a reason", 500),
});

/** Registrar adds a course at any time, with a reason kept in the audit log. */
export async function registrarRegister(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: registerSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("registrar_register", {
          p_student_id: d.student_id,
          p_offering_id: d.offering_id,
          p_reason: d.reason,
        }),
      );
      return "Course added.";
    },
  );
}

const dropSchema = z.object({ registration_id: uuid(), reason: requiredText("a reason", 500) });

export async function registrarDrop(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: dropSchema, revalidate: ["/students"] },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("registrar_drop", {
          p_registration_id: d.registration_id,
          p_reason: d.reason,
        }),
      );
      return "Course dropped.";
    },
  );
}

const portalSchema = z.object({
  student_id: uuid(),
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase()),
});

/** Creates the student's portal sign-in (Super Admin, SPEC.md 5.3 and 7.5). */
export async function createStudentLogin(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    { roles: ["super_admin"], schema: portalSchema, revalidate: ["/students"], demoBlocked: true },
    async (d, { supabase }) => {
      const student = must(
        await supabase
          .from("students")
          .select("first_name, last_name, user_id")
          .eq("id", d.student_id)
          .single(),
      );
      if (student.user_id) throw new ActionError("This student already has a portal sign-in.");
      const { userId, password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: `${student.first_name} ${student.last_name}`,
        role: "student",
      });
      must(
        await supabase
          .from("students")
          .update({ user_id: userId, email: d.email })
          .eq("id", d.student_id),
      );
      return `Portal sign-in created for ${d.email}. Temporary password: ${password} (shown once; ask the student to change it).`;
    },
  );
}

/** Places a student in a section for the section's year, replacing that year's placement. */
async function placeInSection(supabase: SchoolDb, studentId: string, sectionId: string) {
  const section = must(
    await supabase.from("sections").select("academic_year_id").eq("id", sectionId).single(),
  );
  must(
    await supabase.from("student_placements").upsert(
      {
        student_id: studentId,
        section_id: sectionId,
        academic_year_id: section.academic_year_id,
      },
      { onConflict: "student_id,academic_year_id" },
    ),
  );
}

const placementSchema = z.object({ student_id: uuid(), section_id: uuid("a class") });

export async function placeStudent(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: REGISTRAR, schema: placementSchema, revalidate: ["/students", "/academics"] },
    async (d, { supabase }) => {
      await placeInSection(supabase, d.student_id, d.section_id);
      return "Class placement saved.";
    },
  );
}

const guardianLoginSchema = z.object({
  guardian_id: uuid(),
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase()),
});

/** Creates a parent's portal sign-in for a guardian (Super Admin, High School). */
export async function createParentLogin(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: ["super_admin"],
      schema: guardianLoginSchema,
      revalidate: ["/students"],
      demoBlocked: true,
    },
    async (d, { supabase }) => {
      const guardian = must(
        await supabase
          .from("guardians")
          .select("first_name, last_name, user_id")
          .eq("id", d.guardian_id)
          .single(),
      );
      if (guardian.user_id) throw new ActionError("This guardian already has a portal sign-in.");
      const { userId, password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: `${guardian.first_name} ${guardian.last_name}`,
        role: "parent",
      });
      must(
        await supabase
          .from("guardians")
          .update({ user_id: userId, email: d.email })
          .eq("id", d.guardian_id),
      );
      return `Parent sign-in created for ${d.email}. Temporary password: ${password} (shown once; ask them to change it).`;
    },
  );
}
