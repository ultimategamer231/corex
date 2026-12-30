import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isDocumentKind } from "@/lib/document";
import { documentFile, loadDocument } from "@/lib/documents";
import { noteExport } from "@/lib/exports";
import { words } from "@/words";
import { requireSalesReader } from "@/lib/selling";

type Props = { params: Promise<{ kind: string; id: string }> };
const days = z.object({ from: z.iso.date(), to: z.iso.date() });

/** Every document of selling as a PDF: /invoices/file/quote/<id>/pdf. A statement needs its days. */
export async function GET(request: Request, { params }: Props) {
  const { supabase } = await requireSalesReader();
  const { kind, id } = await params;
  if (!isUuid(id) || !isDocumentKind(kind)) notFound();
  const asked = days.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (kind === "statement" && !asked.success) notFound();
  const doc = await loadDocument(supabase, kind, id, asked.data);
  if (!doc) notFound();
  // A statement is a list of everything with a customer; one invoice is everyday paper.
  if (kind === "statement" && asked.data)
    await noteExport(supabase, words.papers.statement, "pdf", [asked.data.from, asked.data.to]);
  return documentFile(doc);
}
