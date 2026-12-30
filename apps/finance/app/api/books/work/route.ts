import { SyncError } from "@corex/core/offline/server";
import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { dbMessage } from "@/lib/action";
import { booksOnDevice, deviceSecret } from "@/lib/books/server";
import { sentSchema, WORK_TABLE } from "@/lib/books/work";
import { product } from "@/lib/product";
import { RECORDERS } from "@/lib/roles";
import { sameOrigin } from "@/lib/same-origin";

const answerSchema = z.object({ state: z.enum(["booked", "waiting", "gap"]) });

/**
 * One thing that was done without internet (FIN-38). An address of its own, not a server
 * action: a device that was offline while a new version came must still be able to send.
 */
export async function POST(request: Request): Promise<Response> {
  if (!booksOnDevice()) return new Response(null, { status: 404 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400 });
  const result = await product.receiveSync(
    form,
    ({ supabase, allowed, parse }) => ({
      [WORK_TABLE]: async ({ id, payload }) => {
        allowed(RECORDERS);
        const work = parse(sentSchema, payload);
        const { data, error } = await supabase.rpc("receive_device_work", {
          p_secret: (await deviceSecret()) ?? "",
          p_id: id,
          p_seq: work.seq,
          p_kind: work.kind,
          p_payload: work.data as Json,
          p_made_at: work.madeAt,
          p_sent_at: work.sentAt,
        });
        if (error) throw new SyncError(dbMessage(error));
        // "waiting" has arrived too: from now on the office looks after it.
        if (answerSchema.parse(data).state === "gap")
          throw new SyncError("Something from before this has not arrived yet.");
        return "created";
      },
    }),
    { revalidate: false },
  );
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
