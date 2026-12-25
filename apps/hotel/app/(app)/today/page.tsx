import { dueOf } from "@/lib/bill";
import { longDay } from "@corex/product/format";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { BedDouble, LogIn, LogOut, SprayCan } from "lucide-react";
import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeskButtons } from "@/components/desk-buttons";
import { Arrivals, Leaving } from "@/components/today-lists";
import { must } from "@/lib/action";
import { arrivals, clockTime, freeTonight, getBoard, leaving } from "@/lib/board";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { getRules } from "@/lib/rules-row";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Front desk" };

export default async function FrontDeskPage() {
  const { supabase } = await requireRoles(DESK);
  must(await supabase.rpc("catch_up"));
  const [board, today, { timezone }, rules] = await Promise.all([
    getBoard(),
    getToday(),
    getSettings(),
    getRules(),
  ]);
  const now = new Date();
  const free = board.filter((r) => freeTonight(r, today)).length;
  const dirty = board.filter((r) => !r.stay_id && !r.repair_id && r.state !== "clean");
  const cleaning = dirty.filter((r) => r.state === "cleaning").length;
  const out = leaving(board, today);
  const due = await dueOf(out.map((r) => r.stay_booking));
  const coming = arrivals(board);
  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Front desk"
        description={`${longDay(today)}, ${clockTime(now, timezone)}`}
        actions={<DeskButtons />}
      />
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <Stat
            icon={<BedDouble />}
            label="Free tonight"
            value={free}
            detail={`of ${board.length} rooms`}
            href="/rooms"
          />
          <Stat
            icon={<SprayCan />}
            label="To clean"
            value={dirty.length}
            detail={cleaning ? `${cleaning} being cleaned` : "None started"}
            href="/clean"
          />
          <Stat icon={<LogIn />} label="Still to arrive" value={coming.length} />
          <Stat icon={<LogOut />} label="Still to leave" value={out.length} />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Leaving
            rooms={out}
            timezone={timezone}
            now={now}
            until={rules.check_out_until.slice(0, 5)}
            due={due}
          />
          <Arrivals list={coming} today={today} />
        </div>
      </div>
    </>
  );
}
