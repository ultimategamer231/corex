import { getAccess } from "@corex/product/subscription";
import { z } from "zod";
import { must, orNull } from "@/lib/action";
import { isDay } from "@/lib/days";
import { BAR, DESK, HOUSE } from "@/lib/roles";
import { sameOrigin } from "@/lib/same-origin";
import { getSession, memberHas } from "@/lib/session";

const signalSchema = z.object({
  /** The copy on the device; null when it has none. */
  version: z.number().int().nonnegative().nullable(),
  day: z.string().refine(isDay).nullable(),
  stamp: z.string().max(200).nullable(),
  /** Work on the device that was not sent yet, of everybody. */
  waiting: z.number().int().min(0).max(100_000),
});

/**
 * Every minute from an open page (docs/hotel-plan.md, HOT-12): what the device has and still
 * has to send. The answer holds a new copy when something has changed. Signed out: a redirect.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  // The subscription has ended (docs/no-grace-plan.md): no new copy and no new work without
  // internet. What waits on the device stays there and is sent once the system is open again.
  if ((await getAccess()).mode !== "open") {
    return Response.json({ stamp: null }, { headers: { "Cache-Control": "no-store" } });
  }
  const { supabase, member } = await getSession();
  const signal = signalSchema.safeParse(await request.json().catch(() => null));
  if (!signal.success) return new Response(null, { status: 400 });
  const { version, day, stamp, waiting } = signal.data;
  const answer = (body: { stamp: string | null; copy?: unknown }) =>
    Response.json(body, { headers: { "Cache-Control": "no-store" } });
  if (memberHas(member, DESK)) {
    const now = must(
      await supabase.rpc("desk_signal", {
        p_version: orNull(version),
        p_day: orNull(day),
        p_waiting: waiting,
      }),
    ) as string | null;
    if (now === null) return answer({ stamp: null });
    return answer(
      now === stamp ? { stamp: now } : { stamp: now, copy: must(await supabase.rpc("desk_copy")) },
    );
  }
  const bar = memberHas(member, BAR);
  if (bar || memberHas(member, HOUSE)) {
    // The list of rooms is good for five minutes. Open bills change with every order.
    const made = Date.parse(stamp ?? "");
    if (Date.now() - made < (bar ? 5_000 : 5 * 60_000)) return answer({ stamp });
    return answer({
      stamp: new Date().toISOString(),
      copy: must(await supabase.rpc("desk_copy")),
    });
  }
  return answer({ stamp: null });
}
