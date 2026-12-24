import { EmptyState } from "@corex/ui/components/empty-state";
import { CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import { MyEventCard } from "@/components/my-events";
import { requireMe } from "@/lib/my";

export const metadata: Metadata = { title: "Events" };

export default async function MyEventsPage() {
  const { events } = await requireMe();
  return (
    <>
      <h1 className="font-display text-[26px] leading-tight font-extrabold">Events</h1>
      {events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays />}
          title="Nothing planned yet"
          description="Events you are invited to appear here, and you can say if you will come."
        />
      ) : (
        events.map((e) => <MyEventCard key={e.id} event={e} />)
      )}
    </>
  );
}
