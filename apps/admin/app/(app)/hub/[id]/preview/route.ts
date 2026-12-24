import { z } from "zod";
import { hashToken, randomToken } from "@/lib/auth/tokens";
import { websiteUrl } from "@/lib/hub";
import { AdminAuthError, requireAdmin } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

/** "See the page": the website shows this tool as it is now, for an hour, to who has the link. */
export async function GET(_request: Request, { params }: Context) {
  let session;
  try {
    session = await requireAdmin();
  } catch (error) {
    if (error instanceof AdminAuthError) return new Response("Please sign in.", { status: 401 });
    throw error;
  }
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found.", { status: 404 });
  const token = randomToken();
  const { error } = await session.supabase.rpc("create_hub_preview", {
    p_tool: id,
    p_token_hash: hashToken(token),
  });
  if (error) return new Response("Not found.", { status: 404 });
  return Response.redirect(`${websiteUrl()}/hub/preview/${token}`, 303);
}
