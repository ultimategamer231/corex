// Reads one document and prints it: the same file for the office and behind the private link.
import type { Json } from "@corex/db/types/finance";
import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { productEnv } from "@corex/product/env";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import type { DocumentKind, OrderDoc, SalesDocument } from "./document";
import { loadLook } from "./look";
import { letterhead } from "./org";
import { fileName, paperFor } from "./paper";
import { PAPER_FONTS } from "./paper-fonts";
import { type FinanceDb, getAdminSupabase } from "./supabase";

/** The kind of the document that comes back is the kind asked for. */
export async function loadDocument<K extends DocumentKind>(
  db: FinanceDb,
  kind: K,
  id: string,
  days?: { from: string; to: string },
): Promise<Extract<SalesDocument, { kind: K }> | null> {
  const p_params: Json = days ?? {};
  const doc: unknown = rows(await db.rpc("read_document", { p_kind: kind, p_id: id, p_params }));
  return doc as Extract<SalesDocument, { kind: K }> | null;
}

/** A logo never changes under the same path (settings/documents), so it is fetched once. */
const logos = new Map<string, string | null>();

/** The logo itself, as a data address; null when there is none or it cannot be read. */
export async function logoData(path: string | null): Promise<string | null> {
  if (!path) return null;
  const known = logos.get(path);
  if (known !== undefined) return known;
  const { data } = await getAdminSupabase().storage.from(productEnv().bucket).download(path);
  if (!data) return null;
  const bytes = Buffer.from(await data.arrayBuffer());
  const type = pictureType(bytes);
  const logo = type && `data:${type};base64,${bytes.toString("base64")}`;
  if (logos.size > 20) logos.clear();
  logos.set(path, logo);
  return logo;
}

/** What the file really is, whatever its name says. */
export function pictureType(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  const starts = (...signs: number[]) => signs.every((sign, i) => bytes[i] === sign);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return starts(0xff, 0xd8, 0xff) ? "image/jpeg" : null;
}

/** The business at the top of a report or payslip. */
export async function loadSeller(db: FinanceDb) {
  const [org, look, logo] = await Promise.all([
    letterhead(),
    loadLook(db),
    db
      .from("settings")
      .select("logo_path")
      .maybeSingle()
      .then(({ data }) => logoData(data?.logo_path ?? null)),
  ]);
  const lines = [org.address, [org.phone, org.email].filter(Boolean).join("  ·  ")];
  return { name: org.orgName, lines: lines.filter((l): l is string => Boolean(l)), logo, look };
}

export const loadPaper = async (doc: SalesDocument | OrderDoc) =>
  paperFor(doc, await logoData(doc.paper.seller.logo));

export async function documentFile(doc: SalesDocument | OrderDoc): Promise<Response> {
  const paper = await loadPaper(doc);
  return pdfResponse(await renderBusinessPaper(paper, PAPER_FONTS), fileName(paper));
}
