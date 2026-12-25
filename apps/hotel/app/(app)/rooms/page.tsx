import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import { longDay } from "@corex/product/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeskButtons } from "@/components/desk-buttons";
import { RoomView } from "@/components/room-view";
import { Arrivals, Leaving } from "@/components/today-lists";
import { arrivals, clockTime, freeTonight, leaving } from "@/lib/board";
import { getBoard } from "@/lib/board-data";
import { must } from "@/lib/action";
import { dueOf } from "@/lib/bill";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Room board" };

export default async function RoomBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; look?: string }>;
}) {
  const { supabase } = await requireRoles(DESK);
  must(await supabase.rpc("catch_up"));
  const params = await searchParams;
  const [board, today, { timezone }, rules] = await Promise.all([
    getBoard(),
    getToday(),
    getSettings(),
    getRules(),
  ]);
  const now = new Date();
  const due = await dueOf(leaving(board, today).map((r) => r.stay_booking));
  const free = board.filter((r) => freeTonight(r, today)).length;
  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Room board"
        description={`${longDay(today)}, ${clockTime(now, timezone)}. ${free === 0 ? "Full tonight" : `${free} free tonight`}`}
        actions={<DeskButtons />}
      />
      {board.length === 0 ? (
        <EmptyState
          icon={<BedDouble />}
          title="No rooms yet"
          description="The Owner adds the rooms on the page Rooms and prices."
        />
      ) : (
        <RoomView board={board} today={today} timezone={timezone} now={now} params={params}>
          <Leaving
            rooms={leaving(board, today)}
            timezone={timezone}
            now={now}
            until={rules.check_out_until.slice(0, 5)}
            due={due}
          />
          <Arrivals list={arrivals(board)} today={today} />
        </RoomView>
      )}
    </>
  );
}
