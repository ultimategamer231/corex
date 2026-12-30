import { z } from "zod";
import { answer, askedByDevice } from "@/lib/books/server";
import { keepPiece } from "@/lib/books/photos-server";
import { photoPiece } from "@/lib/books/work";

const ask = photoPiece.extend({ data: z.base64().max(360_000) });

/** One piece of a photo that was taken without internet. */
export async function POST(request: Request): Promise<Response> {
  return askedByDevice(request, ask, async ({ body: { data, ...piece }, session }) =>
    answer({ state: await keepPiece(session, piece, data) }),
  );
}
