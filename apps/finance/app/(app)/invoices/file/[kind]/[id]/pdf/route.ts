import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDocumentKind } from "@/lib/document";
import { documentFile, loadDocument } from "@/lib/documents";
import { requireSelling } from "@/lib/selling";

type Props = { params: Promise<{ kind: string; id: string }> };
const days = z.object({ from: z.iso.date(), to: z.iso.date() });

/** Every document of selling as a PDF: /invoices/file/quote/<id>/pdf. A statement needs its days. */
export async function GET(request: Request, { params }: Props) {
  const { supabase } = await requireSelling();
  const { kind, id } = await params;
  if (!isUuid(id) || !isDocumentKind(kind)) notFound();
  const asked = days.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (kind === "statement" && !asked.success) notFound();
  const doc = await loadDocument(supabase, kind, id, asked.data);
  if (!doc) notFound();
  return documentFile(doc);
}
