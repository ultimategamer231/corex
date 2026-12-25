import { getMine, getWelcome } from "@/lib/online";
import { calendarFile } from "@/lib/stay";

/** The stay as a file for the phone's calendar; only for a booking of this phone. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [hotel, mine, { id }] = await Promise.all([getWelcome(), getMine(), params]);
  const b = mine.find((x) => x.id === id && (x.status === "booked" || x.status === "in"));
  if (!b) return new Response("Not found", { status: 404 });
  const file = calendarFile({
    id: b.id,
    title: `${hotel.org_name}, ${b.types}`,
    from: b.from,
    until: b.until,
    text: [
      `Booking ${b.number}`,
      `Arrive from ${hotel.check_in_from.slice(0, 5)}, leave until ${hotel.check_out_until.slice(0, 5)}`,
      ...(hotel.phone ? [hotel.phone] : []),
    ].join("\n"),
    place: hotel.address,
    stamp: new Date(),
  });
  return new Response(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${b.number}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
