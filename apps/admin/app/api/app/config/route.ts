import { connection } from "next/server";
import { minVersionFrom } from "@/lib/app-device";
import { contextFrom } from "@/lib/request-context";
import { getServiceSupabase } from "@/lib/supabase";

/**
 * Public, for the Corex Admin app before anyone signs in: only the lowest app version
 * the admin still accepts (Settings → Security), so an old app can ask for an update.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const { data, error } = await getServiceSupabase(contextFrom(request.headers))
    .from("settings")
    .select("config")
    .single();
  if (error) {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { ok: true, minVersion: minVersionFrom(data.config) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
