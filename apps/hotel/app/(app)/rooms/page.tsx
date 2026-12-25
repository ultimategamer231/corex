import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { longDay } from "@corex/product/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { DeskButtons } from "@/components/desk-buttons";
import { Pills } from "@/components/pills";
import { RoomCard, untilWords } from "@/components/room-card";
import { RoomMark } from "@/components/room-look";
import { Cell, Head, HotelTable } from "@/components/table";
import { Arrivals, Leaving } from "@/components/today-lists";
import {
  arrivals,
  type BoardRoom,
  clockTime,
  freeTonight,
  getBoard,
  leaving,
  LOOK_LABEL,
  roomLook,
} from "@/lib/board";
import { must } from "@/lib/action";
import { dueOf } from "@/lib/bill";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { floorName } from "@/lib/rooms";
import { getRules } from "@/lib/rules-row";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Room board" };

const SHOW = {
  all: "All",
  in: "Taken",
  leave: "Leaves today",
  ready: "Ready",
  clean: "To clean",
  repair: "Under repair",
} as const;
type Show = keyof typeof SHOW;

export default async function RoomBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; look?: string }>;
}) {
  const { supabase } = await requireRoles(DESK);
  must(await supabase.rpc("catch_up"));
  const params = await searchParams;
  const show: Show = params.show && params.show in SHOW ? (params.show as Show) : "all";
  const list = params.look === "list";
  const [board, today, { timezone }, rules] = await Promise.all([
    getBoard(),
    getToday(),
    getSettings(),
    getRules(),
  ]);
  const now = new Date();
  const due = await dueOf(leaving(board, today).map((r) => r.stay_booking));
  const kind = (r: BoardRoom): Show => {
    const look = roomLook(r, today);
    return look === "dirty" || look === "cleaning" ? "clean" : look;
  };
  const shown = board.filter((r) => show === "all" || kind(r) === show);
  const free = board.filter((r) => freeTonight(r, today)).length;
  const floors = [...new Set(shown.map((r) => r.floor))];
  const link = (to: { show?: string; look?: string }) => {
    const p = { show: params.show, look: params.look, ...to };
    return `/rooms?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString()}`;
  };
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
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <Pills
              label="Show rooms"
              items={(Object.keys(SHOW) as Show[]).map((key) => ({
                href: link({ show: key === "all" ? "" : key }),
                label: SHOW[key],
                icon:
                  key === "all" ? undefined : <RoomMark look={key === "clean" ? "dirty" : key} />,
                count: key === "all" ? board.length : board.filter((r) => kind(r) === key).length,
                active: key === show,
              }))}
            />
            <Pills
              label="Look"
              items={[
                { href: link({ look: "" }), label: "Board", active: !list },
                { href: link({ look: "list" }), label: "List", active: list },
              ]}
            />
          </div>
          <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
            <div className="flex min-w-0 flex-col gap-7">
              {shown.length === 0 ? (
                <p className="text-[15px] text-ink-soft">No room like this now.</p>
              ) : list ? (
                <RoomTable rooms={shown} today={today} timezone={timezone} now={now} />
              ) : (
                floors.map((floor) => {
                  const rooms = shown.filter((r) => r.floor === floor);
                  const count = (...kinds: Show[]) =>
                    rooms.filter((r) => kinds.includes(kind(r))).length;
                  return (
                    <section
                      key={floor}
                      aria-labelledby={`floor-${floor}`}
                      className="flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <h2 id={`floor-${floor}`} className="text-lg font-bold">
                          {floorName(floor)}
                        </h2>
                        <p className="text-sm text-ink-soft">
                          {[
                            [count("in", "leave"), "taken"],
                            [count("ready"), "ready"],
                            [count("clean"), "to clean"],
                            [count("repair"), "under repair"],
                          ]
                            .filter(([n]) => n)
                            .map(([n, word]) => `${n} ${word}`)
                            .join(", ")}
                        </p>
                      </div>
                      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-5">
                        {rooms.map((r) => (
                          <li key={r.id} className="flex min-w-0">
                            <RoomCard
                              room={r}
                              look={roomLook(r, today)}
                              timezone={timezone}
                              now={now}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <Leaving
                rooms={leaving(board, today)}
                timezone={timezone}
                now={now}
                until={rules.check_out_until.slice(0, 5)}
                due={due}
              />
              <Arrivals list={arrivals(board)} today={today} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function RoomTable({
  rooms,
  today,
  timezone,
  now,
}: {
  rooms: BoardRoom[];
  today: string;
  timezone: string;
  now: Date;
}) {
  return (
    <HotelTable label="Rooms">
      <Head columns={["Room", "State", "Guest", "Next guest"]} />
      <tbody>
        {rooms.map((r) => {
          const look = roomLook(r, today);
          return (
            <tr key={r.id}>
              <Cell>
                <Link
                  href={`/rooms/${r.id}`}
                  className="inline-flex min-h-11 min-w-11 items-center font-bold text-primary hover:underline"
                >
                  {r.number}
                </Link>
                <p className="-mt-2 text-sm text-muted">{r.type_name}</p>
              </Cell>
              <Cell>
                <span className="inline-flex items-center gap-2 font-semibold whitespace-nowrap">
                  <RoomMark look={look} />
                  {LOOK_LABEL[look]}
                </span>
              </Cell>
              <Cell>
                {r.stay_guest ? (
                  <>
                    <span className="font-semibold">{r.stay_guest}</span>
                    <span className="block text-sm text-ink-soft">
                      {untilWords(r, look, timezone, now)}
                    </span>
                  </>
                ) : (
                  <span className="text-muted">{r.repair_what ?? "-"}</span>
                )}
              </Cell>
              <Cell>
                {r.next_guest ? (
                  `${r.next_guest}${r.next_at ? `, ${r.next_at.slice(0, 5)}` : ""}`
                ) : (
                  <span className="text-muted">-</span>
                )}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </HotelTable>
  );
}
