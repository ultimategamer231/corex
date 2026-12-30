import { rows } from "@corex/product/queries";
import { rangeOf } from "./pages";

type Counted<T> =
  | { data: T[]; error: null; count: number | null }
  | { data: null; error: { message: string; code?: string }; count: number | null };

/**
 * One page of a list, with how many rows there are in all. Rows can be gone since the page
 * before was opened: then there is no such page any more, and the first one is shown.
 */
export async function readPage<T>(
  page: number,
  read: (from: number, to: number) => PromiseLike<Counted<T>>,
): Promise<{ list: T[]; total: number; page: number }> {
  const result = await read(...rangeOf(page));
  if (page > 1 && (result.error?.code === "PGRST103" || result.data?.length === 0))
    return readPage(1, read);
  return { list: rows(result), total: result.count ?? 0, page };
}

/** The address of a page of a list, with the choices above it. */
export function pageHref(
  path: string,
  choices: Record<string, string | undefined>,
  { name = "page", at }: { name?: string; /** openedAt() */ at?: string } = {},
) {
  return (page: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(choices)) if (value) query.set(key, value);
    if (page > 1) {
      query.set(name, String(page));
      if (at) query.set("at", at);
    }
    return query.size ? `${path}?${query.toString()}` : path;
  };
}

/**
 * The moment a list was opened. Its later pages carry it in their address (`at`) and leave
 * out what was added since, so no row moves to the next page and is seen twice (FIN-94).
 */
export function openedAt(value: string | string[] | undefined, now = new Date()): string {
  const asked = typeof value === "string" ? new Date(value) : now;
  return Number.isNaN(asked.getTime()) || asked > now ? now.toISOString() : asked.toISOString();
}
