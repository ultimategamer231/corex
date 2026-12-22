import { connection } from "next/server";
import {
  compareVersions,
  fromApp,
  installHash,
  minVersionFrom,
  registerError,
  registerSchema,
} from "@/lib/app-device";
import { contextFrom } from "@/lib/request-context";
import { getServiceSupabase, getSupabase } from "@/lib/supabase";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * The Corex Admin app (docs/admin-android-plan.md) calls this when it starts, with the
 * phone's signed-in session: it sets the phone up the first time, keeps its app version
 * and push token current, and links the session to the phone (decision A2). The answer
 * carries the phone's lock time, whose phone it is and whether this app version is still supported.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (!fromApp(request.headers)) {
    return Response.json({ ok: false, error: "Not allowed" }, { status: 403, headers: NO_STORE });
  }
  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { ok: false, code: "invalid", error: "Send the install id and app version." },
      { status: 400, headers: NO_STORE },
    );
  }
  const { installId, appVersion, name, pushToken, notifications } = parsed.data;
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("register_admin_device", {
    p_install_hash: installHash(installId),
    p_app_version: appVersion,
    p_name: name,
    p_push_token: notifications === false ? undefined : pushToken,
  });
  const device = data?.[0];
  if (error || !device) {
    const refusal = registerError(error ?? { message: "Nothing was saved" });
    return Response.json(
      { ok: false, code: refusal.code, error: refusal.message },
      { status: refusal.status, headers: NO_STORE },
    );
  }
  if (notifications === false) {
    await getServiceSupabase(contextFrom(request.headers))
      .from("admin_devices")
      .update({ push_token: null })
      .eq("id", device.id);
  }
  const [{ data: settings }, { data: owner }] = await Promise.all([
    supabase.from("settings").select("config").single(),
    supabase.from("admin_devices").select("admins(name)").eq("id", device.id).single(),
  ]);
  const minVersion = minVersionFrom(settings?.config);
  return Response.json(
    {
      ok: true,
      device: { id: device.id, name: device.name, lockAfterMinutes: device.lock_after_minutes },
      // Shown on the app's lock screen ("Signed in as").
      admin: { name: owner?.admins.name ?? "" },
      minVersion,
      supported: compareVersions(appVersion, minVersion) >= 0,
    },
    { headers: NO_STORE },
  );
}
