import type { Json } from "@corex/db/types/hotel";
import { SyncError } from "@corex/core/offline/server";
import { z } from "zod";
import { dbMessage } from "@/lib/action";
import { WORK_KINDS } from "@/lib/offline/work";
import { product } from "@/lib/product";
import { STAFF } from "@/lib/roles";
import { sameOrigin } from "@/lib/same-origin";

const workSchema = z.object({ at: z.iso.datetime(), data: z.record(z.string(), z.json()) });

/**
 * One thing that was done without internet (HOT-21). An address of its own, not a server
 * action: a computer that was offline while a new version came must still be able to send.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400 });
  const result = await product.receiveSync(
    form,
    ({ supabase, allowed, parse }) =>
      Object.fromEntries(
        WORK_KINDS.map((kind) => [
          kind,
          async ({ id, payload }) => {
            // Which work belongs to which role is in the database.
            allowed(STAFF);
            const { at, data } = parse(workSchema, payload);
            const answer = await supabase.rpc("desk_apply", {
              p_id: id,
              p_kind: kind,
              p_at: at,
              p_payload: data as Json,
            });
            if (answer.error) throw new SyncError(dbMessage(answer.error));
            // "attention" is stored too: the Manager has it now.
            return answer.data === "exists" ? "exists" : "created";
          },
        ]),
      ),
    { revalidate: false },
  );
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
