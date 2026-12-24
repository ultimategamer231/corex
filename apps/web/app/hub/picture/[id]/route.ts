import { hubStoreFromEnv } from "@/lib/hub/store";

type Context = { params: Promise<{ id: string }> };

const TYPES = ["image/png", "image/jpeg"];

/** A picture of a published tool from the private bucket, or of a draft with its preview link. */
export async function GET(request: Request, { params }: Context) {
  const preview = new URL(request.url).searchParams.get("preview");
  try {
    const picture = await hubStoreFromEnv().picture((await params).id, preview);
    const type = picture?.type.split(";")[0] ?? "";
    if (!picture || !TYPES.includes(type)) return new Response("Not found.", { status: 404 });
    return new Response(picture, {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        // A picture never changes under its address; a hidden tool's goes within 5 minutes.
        "Cache-Control": preview ? "private, no-store" : "public, max-age=300, s-maxage=300",
      },
    });
  } catch {
    return new Response("Try again.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
