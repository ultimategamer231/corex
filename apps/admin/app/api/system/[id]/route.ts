import { connection } from "next/server";
import { z } from "zod";
import { contextFrom } from "@/lib/request-context";
import { getServiceSupabase } from "@/lib/supabase";

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * A client's own system asks until which day it is open (SPEC-ADMIN.md 9.8). Its number, a
 * random uuid only that system and Corex Admin know, is all it sends; the answer is dates and
 * two yes-or-no facts, never a name or an amount.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return answer({ ok: false }, 404);
  const { data, error } = await getServiceSupabase(contextFrom(request.headers)).rpc(
    "system_access",
    { p_deployment_id: id.data },
  );
  if (error) return answer({ ok: false }, 503);
  return data[0] ? answer(data[0]) : answer({ ok: false }, 404);
}
