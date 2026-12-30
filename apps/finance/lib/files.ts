import { randomUUID } from "node:crypto";
import { ActionError } from "./action";
import { productEnv } from "@corex/product/env";
import { words } from "@/words";
import { RECEIPT_FIELDS } from "./receipts";
import { getAdminSupabase } from "./supabase";

const E = words.money.errors;

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** Largest receipt file; the demo allows 1 MB (SPEC.md 11.3). */
export function maxReceiptBytes(): number {
  return productEnv().demo ? 1_000_000 : 5_000_000;
}

/** The photos of a form: "receipt", "receipt_2" and so on. Empty fields are left out. */
export function receiptsOf(form: FormData): File[] {
  return RECEIPT_FIELDS.map((name) => form.get(name)).filter(
    (f): f is File => f instanceof File && f.size > 0,
  );
}

/**
 * Stores receipt photos or PDFs in this organization's private bucket and returns their
 * `files` ids. Callers have checked the member's role; the service role writes the
 * files because storage has no per-role policies (SPEC.md 4.3.6).
 */
export async function uploadReceipts(
  files: File[],
  ownerId: string,
  userId: string,
  owner: "money_entries" | "bills" = "money_entries",
) {
  // Look at all of them first, so nothing is stored for a form that is refused.
  for (const file of files) {
    if (!TYPES[file.type]) throw new ActionError(E.file);
    if (file.size > maxReceiptBytes())
      throw new ActionError(E.fileSize(maxReceiptBytes() / 1_000_000));
  }
  return Promise.all(files.map((file) => uploadReceipt(file, ownerId, userId, owner)));
}

async function uploadReceipt(
  file: File,
  ownerId: string,
  userId: string,
  owner: string,
): Promise<string> {
  const admin = getAdminSupabase();
  const path = `receipts/${randomUUID()}.${TYPES[file.type]}`;
  const { error } = await admin.storage
    .from(productEnv().bucket)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new ActionError(E.upload);
  const { data, error: rowError } = await admin
    .from("files")
    .insert({
      bucket_path: path,
      owner_table: owner,
      owner_id: ownerId,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: userId,
    })
    .select("id")
    .single();
  if (rowError) throw new ActionError(E.upload);
  return data.id;
}

/** Short-lived links to stored files, for members who can see their record. */
export type StoredFile = { id: string; url: string; picture: boolean };
export async function signedFiles(ids: string[]): Promise<StoredFile[]> {
  if (ids.length === 0) return [];
  const admin = getAdminSupabase();
  const found = await admin.from("files").select("id, bucket_path, mime_type").in("id", ids);
  const data = found.data?.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (!data?.length) return [];
  const signed = await admin.storage.from(productEnv().bucket).createSignedUrls(
    data.map((f) => f.bucket_path),
    300,
  );
  return (signed.data ?? []).flatMap((s, i) =>
    s.signedUrl && data[i]
      ? [
          {
            id: data[i].id,
            url: s.signedUrl,
            picture: data[i].mime_type?.startsWith("image/") ?? false,
          },
        ]
      : [],
  );
}
