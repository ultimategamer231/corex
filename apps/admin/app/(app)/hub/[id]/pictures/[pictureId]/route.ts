import { z } from "zod";
import { hubBucket } from "@/lib/hub-data";
import { AdminAuthError, requireAdmin } from "@/lib/session";

type Context = { params: Promise<{ id: string; pictureId: string }> };

/** A tool's picture for the admin, also of a draft. */
export async function GET(_request: Request, { params }: Context) {
  let session;
  try {
    session = await requireAdmin();
  } catch (error) {
    if (error instanceof AdminAuthError) return new Response("Please sign in.", { status: 401 });
    throw error;
  }
  const { id, pictureId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(pictureId).success)
    return new Response("Not found.", { status: 404 });
  const { data } = await session.supabase
    .from("hub_pictures")
    .select("storage_path, mime_type")
    .eq("id", pictureId)
    .eq("tool_id", id)
    .not("uploaded_at", "is", null)
    .maybeSingle();
  if (!data) return new Response("Not found.", { status: 404 });
  const file = await session.service().storage.from(hubBucket()).download(data.storage_path);
  if (file.error) return new Response("The picture is not available.", { status: 404 });
  return new Response(file.data, {
    headers: {
      "Content-Type": data.mime_type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
