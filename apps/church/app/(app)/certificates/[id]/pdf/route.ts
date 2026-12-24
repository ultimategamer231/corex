import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { z } from "zod";
import { certificatePdf } from "@/lib/certificate-pdf";
import type { Certificate } from "@/lib/certificates";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Only a signed certificate is printed (CHU-18). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(OFFICE);
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const c = rows(await supabase.rpc("certificate_list", { p_id: id })).at(0) as
    Certificate | undefined;
  if (c?.status !== "signed") notFound();
  return certificatePdf(c);
}
