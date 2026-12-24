import { HUB_FILE_LINK_SECONDS, HUB_XLSX } from "@corex/core/hub";
import { z } from "zod";
import { hubBucket } from "@/lib/hub-data";
import { AdminAuthError, requireAdmin } from "@/lib/session";

type Context = { params: Promise<{ id: string; fileId: string }> };

/** Any version of a tool's file, for the admin, through a link that ends after 10 minutes. */
export async function GET(_request: Request, { params }: Context) {
  let session;
  try {
    session = await requireAdmin();
  } catch (error) {
    if (error instanceof AdminAuthError) return new Response("Please sign in.", { status: 401 });
    throw error;
  }
  const { id, fileId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(fileId).success)
    return new Response("Not found.", { status: 404 });
  // Read as the admin, so row-level security decides; only then sign the path.
  const { data } = await session.supabase
    .from("hub_files")
    .select("storage_path, version, mime_type, hub_tools!inner (slug)")
    .eq("id", fileId)
    .eq("tool_id", id)
    .not("uploaded_at", "is", null)
    .maybeSingle();
  if (!data) return new Response("Not found.", { status: 404 });
  const extension = data.mime_type === HUB_XLSX ? "xlsx" : "pdf";
  const signed = await session
    .service()
    .storage.from(hubBucket())
    .createSignedUrl(data.storage_path, HUB_FILE_LINK_SECONDS, {
      download: `${data.hub_tools.slug}-version-${data.version}.${extension}`,
    });
  if (signed.error) return new Response("The file is not available.", { status: 404 });
  return Response.redirect(signed.data.signedUrl, 303);
}
