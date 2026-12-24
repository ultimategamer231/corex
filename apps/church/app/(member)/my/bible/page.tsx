import type { Metadata } from "next";
import { Bible } from "@/components/bible";
import { shortDay } from "@/lib/door";
import { requireMe } from "@/lib/my";

export const metadata: Metadata = { title: "Bible" };

export default async function MyBiblePage() {
  const { events } = await requireMe();
  return (
    <>
      <div>
        <h1 className="font-display text-[26px] leading-tight font-extrabold">Bible</h1>
        <p className="text-[15px] text-ink-soft">King James Version</p>
      </div>
      <Bible
        readings={events.flatMap((e) =>
          e.reading && !e.cancelled
            ? [{ id: e.id, reading: e.reading, name: `${e.name}, ${shortDay(e.event_date)}` }]
            : [],
        )}
      />
    </>
  );
}
