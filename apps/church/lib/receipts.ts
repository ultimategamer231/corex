import { productEnv } from "@corex/product/env";
import { cleanJpeg } from "@corex/product/jpeg";
import { rows } from "@corex/product/queries";
import { randomUUID } from "node:crypto";
import { ActionError, must } from "./action";
import { getAdminSupabase, type ChurchDb } from "./supabase";

/** The form makes a photo of a few hundred KB; this only stops something else. */
const MAX_BYTES = 2_000_000;

const bucket = () => getAdminSupabase().storage.from(productEnv().bucket);

/** The photo of a form, or null when none was chosen. */
export function photoOf(form: FormData): File | null {
  const photo = form.get("photo");
  return photo instanceof File && photo.size > 0 ? photo : null;
}

/**
 * Keeps the photo of a receipt in the church's private bucket. The database checks who
 * may add one; only the picture itself is written with the service role, since storage
 * has no rules per role.
 */
export async function saveReceipt(db: ChurchDb, expense: string, file: File) {
  if (productEnv().demo) throw new ActionError("Photos are not saved in the demo.");
  if (file.size > MAX_BYTES) throw new ActionError("This photo is too large. Try another.");
  const photo = cleanJpeg(new Uint8Array(await file.arrayBuffer()));
  if (!photo) throw new ActionError("This file is not a photo. Choose a picture.");
  const path = `expenses/${expense}/${randomUUID()}.jpg`;
  // The record first: somebody who may not add one never gets a file into the bucket.
  must(await db.rpc("add_receipt", { p_expense: expense, p_path: path, p_size: photo.length }));
  const { error } = await bucket().upload(path, photo, { contentType: "image/jpeg" });
  if (error) {
    await getAdminSupabase().from("files").delete().eq("bucket_path", path);
    throw new ActionError("The photo could not be saved. Try again.");
  }
}

/** The picture itself, for somebody who may see the expense. */
export async function openReceipt(db: ChurchDb, expense: string, id: string) {
  const list = rows(await db.rpc("receipt_list", { p_expense: expense }));
  const found = list.find((r) => r.id === id);
  if (!found) return null;
  const { data } = await bucket().download(found.path);
  return data;
}
