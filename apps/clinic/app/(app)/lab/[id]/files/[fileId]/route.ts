import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { notFound, redirect } from "next/navigation";
import { signedFileUrl } from "@/lib/files";
import { LAB_VIEW } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Opens a photo or PDF of a result through a 10-minute signed link (CLN-06, CLN-18). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; fileId: string }> },
) {
  const { supabase } = await requireRoles(LAB_VIEW);
  const { id, fileId } = await params;
  if (!isUuid(id) || !isUuid(fileId)) notFound();
  const file = await supabase
    .from("files")
    .select("owner_id")
    .eq("id", fileId)
    .eq("owner_table", "lab_results")
    .maybeSingle()
    .then(rows);
  const result = file
    ? await supabase
        .from("lab_results")
        .select("id")
        .eq("id", file.owner_id)
        .eq("request_id", id)
        .maybeSingle()
        .then(rows)
    : null;
  const url = result ? await signedFileUrl(supabase, result.id, fileId, "lab_results") : null;
  if (!url) notFound();
  redirect(url);
}
