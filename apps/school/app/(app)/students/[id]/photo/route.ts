import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { studentPhotos } from "@/lib/photo";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** A student's photo, for the people who may look up any student. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(OFFICE);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const photo = (await studentPhotos(supabase, [id])).get(id);
  if (!photo) notFound();
  return new Response(new Uint8Array(photo), {
    headers: {
      "Content-Type": "image/jpeg",
      // The disposition also tells the service worker to keep nothing (offline/worker).
      "Content-Disposition": 'inline; filename="photo.jpg"',
      "Cache-Control": "private, no-store",
    },
  });
}
