import { z } from "zod";
import { must } from "@/lib/action";
import { answer, askedByDevice, deviceGone } from "@/lib/books/server";
import { hasAnyRole, MANAGER } from "@/lib/roles";

const ask = z.object({ after: z.number().int().nonnegative() });

/** What was booked since the copy on this device was made: for those who read reports. */
export async function POST(request: Request): Promise<Response> {
  return askedByDevice(
    request,
    ask,
    async ({ body, session, secret }) => {
      if (!hasAnyRole(session.member.roles, MANAGER)) return answer(null, 403);
      const books = await session.supabase.rpc("books_since", {
        p_secret: secret,
        p_after: body.after,
      });
      if (deviceGone(books.error)) return answer(null, 410);
      return answer(must(books));
    },
    { writes: false },
  );
}
