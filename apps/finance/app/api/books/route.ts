import { z } from "zod";
import { must } from "@/lib/action";
import { booksOnDevice, deviceSecret } from "@/lib/books/server";
import { loadAccounts, loadCategories, loadCounterparties } from "@/lib/finance";
import { MANAGER } from "@/lib/roles";
import { getBusiness } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { sameOrigin } from "@/lib/same-origin";
import { requireRoles } from "@/lib/session";

const askSchema = z.object({ after: z.number().int().nonnegative() });

/** What was booked since the copy on this device was made, and the lists its forms need. */
export async function POST(request: Request): Promise<Response> {
  if (!booksOnDevice()) return new Response(null, { status: 404 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const { supabase } = await requireRoles(MANAGER);
  const ask = askSchema.safeParse(await request.json().catch(() => null));
  if (!ask.success) return new Response(null, { status: 400 });
  const secret = await deviceSecret();
  const books = secret
    ? await supabase.rpc("books_since", { p_secret: secret, p_after: ask.data.after })
    : null;
  if (!books || books.error?.code === "42501") return new Response(null, { status: 410 });
  const [accounts, categories, contacts, settings, business] = await Promise.all([
    loadAccounts(supabase),
    loadCategories(supabase),
    loadCounterparties(supabase),
    getSettings(),
    getBusiness(),
  ]);
  return Response.json(
    {
      books: must(books),
      lists: {
        money: accounts
          .filter((a) => a.active)
          .map(({ id, name, currency }) => ({ id, name, currency })),
        costs: categories
          .filter((c) => c.active && c.type === "cost")
          .map(({ id, name }) => ({ id, name })),
        customers: contacts
          .filter((c) => c.type !== "vendor")
          .map(({ id, name }) => ({ id, name })),
        sales: categories.find((c) => c.key === "sales")?.id ?? "",
        country: business.country,
        timezone: settings.timezone,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
