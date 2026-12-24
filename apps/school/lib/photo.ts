import { randomUUID } from "node:crypto";
import { productEnv } from "@corex/product/env";
import { ActionError, must } from "./action";
import { cleanJpeg, MAX_PHOTO_BYTES } from "@corex/product/jpeg";
import { rows } from "./queries";
import { getAdminSupabase, type SchoolDb } from "./supabase";

const bucket = () => getAdminSupabase().storage.from(productEnv().bucket);

/**
 * Keeps a student's photo in the school's private bucket and drops the one before it.
 * The database checks the member's role again and swaps the record in one step; only the
 * picture itself is written with the service role, since storage has no per-role rules.
 */
export async function saveStudentPhoto(db: SchoolDb, studentId: string, file: File) {
  if (file.size > MAX_PHOTO_BYTES) throw new ActionError("This photo is too large. Try another.");
  const photo = cleanJpeg(new Uint8Array(await file.arrayBuffer()));
  if (!photo) throw new ActionError("This file is not a photo. Choose a JPG picture.");
  const path = `students/${studentId}/${randomUUID()}.jpg`;
  const { error } = await bucket().upload(path, photo, { contentType: "image/jpeg" });
  if (error) throw new ActionError("The photo could not be saved. Try again.");
  let old: string | null;
  try {
    old = must(
      await db.rpc("set_student_photo", {
        p_student_id: studentId,
        p_path: path,
        p_size_bytes: photo.length,
      }),
    );
  } catch (failure) {
    await bucket().remove([path]);
    throw failure;
  }
  if (old) await bucket().remove([old]);
}

export async function removeStudentPhoto(db: SchoolDb, studentId: string) {
  const old: string | null = must(await db.rpc("set_student_photo", { p_student_id: studentId }));
  if (old) await bucket().remove([old]);
}

/**
 * The pictures of these students, by student id. The records are read as the signed-in
 * member, so row-level security decides whose photos may be opened. A student whose
 * picture cannot be read is left out.
 */
export async function studentPhotos(
  db: SchoolDb,
  studentIds: string[],
): Promise<Map<string, Buffer>> {
  if (studentIds.length === 0) return new Map();
  const students = rows(
    await db
      .from("students")
      .select("id, files!inner(bucket_path, owner_table, owner_id)")
      .in("id", studentIds),
  );
  const found = await Promise.all(
    students.map(async ({ id, files: file }) => {
      if (file.owner_table !== "students" || file.owner_id !== id) return null;
      const { data } = await bucket().download(file.bucket_path);
      return data ? ([id, Buffer.from(await data.arrayBuffer())] as const) : null;
    }),
  );
  return new Map(found.filter((entry) => entry !== null));
}
