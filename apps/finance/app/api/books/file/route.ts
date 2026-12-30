import { createDecipheriv } from "node:crypto";
import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { must } from "@/lib/action";
import { answer, askedByDevice } from "@/lib/books/server";
import { keepPiece } from "@/lib/books/photos-server";
import { backupPhoto, backupWork, workAnswer } from "@/lib/books/work";
import { getAdminSupabase } from "@/lib/supabase";

const ask = z.object({
  device: z.uuid(),
  item: z.union([backupPhoto, backupWork]),
});

/** One piece of a backup file. Only this server has the key of the person who wrote it. */
export async function POST(request: Request): Promise<Response> {
  return askedByDevice(
    request,
    ask,
    async ({ body: { device, item }, session }) => {
      if (!session.member.roles.includes("owner")) return answer(null, 403);
      const key = must(
        await getAdminSupabase().rpc("device_copy_key", {
          p_device_id: device,
          p_user_id: item.user,
        }),
      );
      const photo = "photo" in item;
      const name = photo ? `photo:${item.photo}:${item.part}` : `work:${item.id}`;
      const plain = opened(key, name, item);
      if (!plain) return answer(null, 422);
      if (photo) return answer({ state: await keepPiece(session, item, plain.toString("base64")) });
      const { data } = z
        .object({ data: z.record(z.string(), z.unknown()) })
        .parse(JSON.parse(plain.toString("utf8")));
      const result = await session.supabase.rpc("receive_kept_work", {
        p_device_id: device,
        p_user_id: item.user,
        p_id: item.id,
        p_seq: item.seq,
        p_kind: item.kind,
        p_payload: data as Json,
        p_made_at: item.madeAt,
        p_clock_off: `${item.clockOff} milliseconds`,
      });
      return answer(workAnswer.parse(must(result)));
    },
    { anyBrowser: true },
  );
}

/** Null when the file was changed, or is not from this business. */
function opened(key: string | null, name: string, { iv, data }: { iv: string; data: string }) {
  if (!key) return null;
  try {
    const bytes = Buffer.from(data, "base64");
    const lock = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(key, "hex"),
      Buffer.from(iv, "base64"),
    );
    lock.setAAD(Buffer.from(name));
    lock.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([lock.update(bytes.subarray(0, -16)), lock.final()]);
  } catch {
    return null;
  }
}
