import { clientIp } from "@/lib/client-ip";
import { hubStoreFromEnv } from "@/lib/hub/store";
import { logError } from "@/lib/log-error";

type Context = { params: Promise<{ slug: string }> };

/** Many people share one address on a mobile network, so this only stops a machine. */
const LIMIT = 120;
const WINDOW_SECONDS = 3600;

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

const go = (location: string) =>
  new Response(null, { status: 303, headers: { ...HEADERS, Location: location } });
const say = (status: number, text: string) =>
  new Response(text, {
    status,
    headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });

/**
 * The file of a free, published tool: counted, then through a link that ends after ten
 * minutes. For anything else (a paid, hidden or unknown one) the visitor goes to the
 * tool's page, which says what there is; no file and no hint of one.
 */
export async function GET(request: Request, { params }: Context) {
  // A browser that fetches ahead is not a person who pressed the button.
  if (/prefetch|preview|prerender/i.test(request.headers.get("sec-purpose") ?? ""))
    return say(503, "Press the button to download.");
  const { slug } = await params;
  try {
    const store = hubStoreFromEnv();
    if (!(await store.allow(`hub:${clientIp(request.headers)}`, LIMIT, WINDOW_SECONDS)))
      return say(429, "Too many downloads from this connection. Please try again in an hour.");
    const url = await store.freeDownload(slug);
    return go(url ?? `/hub/${encodeURIComponent(slug)}`);
  } catch (error) {
    logError("hub download", error);
    return say(503, "The file is not available right now. Please try again in a few minutes.");
  }
}

/** Link checkers ask for the headers only; that is not a download. */
export function HEAD() {
  return new Response(null, { status: 200, headers: HEADERS });
}
