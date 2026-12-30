import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { must } from "@/lib/action";
import { answer, askedByDevice, deviceGone, deviceSecret } from "@/lib/books/server";
import { sentWork, workAnswer } from "@/lib/books/work";
import { getAdminSupabase } from "@/lib/supabase";

const ask = z.object({ work: sentWork, sentAt: z.iso.datetime() });

/** One thing that was done without internet (FIN-38). "waiting" has arrived too. */
export async function POST(request: Request): Promise<Response> {
  return askedByDevice(
    request,
    ask,
    async ({ body: { work, sentAt }, session, secret }) => {
      const result = await session.supabase.rpc("receive_device_work", {
        p_secret: secret,
        p_id: work.id,
        p_seq: work.seq,
        p_kind: work.kind,
        p_payload: work.data as Json,
        p_made_at: work.madeAt,
        p_clock_off: `${work.clockOff} milliseconds`,
        p_sent_at: sentAt,
      });
      if (deviceGone(result.error)) return answer(null, 410);
      return answer(workAnswer.parse(must(result)));
    },
    {
      async withoutAccess({ work }, userId) {
        const admin = getAdminSupabase();
        const secret = await deviceSecret();
        const device = secret
          ? must(await admin.rpc("device_of_secret", { p_secret: secret }))
          : null;
        if (!device) return answer(null, 410);
        const result = await admin.rpc("receive_kept_work", {
          p_device_id: device,
          p_user_id: userId,
          p_id: work.id,
          p_seq: work.seq,
          p_kind: work.kind,
          p_payload: work.data as Json,
          p_made_at: work.madeAt,
          p_clock_off: `${work.clockOff} milliseconds`,
        });
        return answer(workAnswer.parse(must(result)));
      },
    },
  );
}
