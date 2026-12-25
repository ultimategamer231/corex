import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { BedDouble, Lock, Plus } from "lucide-react";
import type { Metadata } from "next";
import { FormField } from "@/components/action-form";
import { Facts, Lines, Note } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable } from "@/components/table";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { OFFICE, OWNER } from "@/lib/roles";
import { byNumber, floorName, roomRuns } from "@/lib/rooms";
import { dayNames, getRules, hour, weekNights } from "@/lib/rules";
import { memberHas, requireRoles } from "@/lib/session";
import { HallPrices } from "./hall-prices";
import {
  addRooms,
  removeExtra,
  removeRoom,
  removeRoomType,
  removeSeason,
  saveExtra,
  saveRoom,
  saveRoomType,
  saveSeason,
} from "./actions";

export const metadata: Metadata = { title: "Rooms and prices" };

type RoomType = {
  id: string;
  name: string;
  detail: string | null;
  sleeps: number;
  price_minor: number;
  weekend_minor: number;
  day_use_minor: number | null;
};
type Room = { id: string; number: string; floor: number; type_id: string };
type Season = { id: string; name: string; from_date: string; until_date: string; percent: number };

const major = (minor: number | null | undefined) => (minor == null ? "" : String(minor / 100));

export default async function PricesPage() {
  const { supabase, member } = await requireRoles(OFFICE);
  const owner = memberHas(member, OWNER);
  const [types, rooms, seasons, rules, settings, today, extras, { on }] = await Promise.all([
    supabase
      .from("room_types")
      .select("id, name, detail, sleeps, price_minor, weekend_minor, day_use_minor")
      .eq("active", true)
      .order("price_minor")
      .order("name")
      .then(rows),
    supabase
      .from("rooms")
      .select("id, number, floor, type_id")
      .eq("active", true)
      .limit(1000)
      .then(rows),
    supabase
      .from("seasons")
      .select("id, name, from_date, until_date, percent")
      .order("from_date")
      .limit(1000)
      .then(rows),
    getRules(),
    getSettings(),
    supabase.rpc("today").then(rows),
    supabase
      .from("extras")
      .select("id, name, price_minor")
      .eq("active", true)
      .order("name")
      .then(rows),
    getFeatures(),
  ]);
  const currency = settings.baseCurrency;
  const named = (id: string) => types.find((t) => t.id === id)?.name ?? "";
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b);
  return (
    <>
      <PageHeader
        title="Rooms and prices"
        description={`${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}, ${types.length} ${types.length === 1 ? "type" : "types"}. Prices in ${currency}.`}
        actions={
          owner ? (
            <>
              {types.length > 0 ? <AddRooms types={types} /> : null}
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add a room type
                  </>
                }
                variant="accent"
                title="Add a room type"
                description="Rooms of one type have the same price."
                action={saveRoomType}
              >
                <TypeFields weekend={rules.weekend_days} />
              </FormDialog>
            </>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        {types.length === 0 ? (
          <EmptyState
            icon={<BedDouble />}
            title="No room types yet"
            description="Start with a type and its price, for example Standard. Then add the room numbers, a whole floor at once."
          />
        ) : (
          <HotelTable label="Room types and prices">
            <Head
              columns={[
                "Room type",
                "Rooms",
                { label: weekNights(rules.weekend_days), right: true },
                { label: dayNames(rules.weekend_days), right: true },
                { label: `Day use, ${rules.day_use_hours} hours`, right: true },
                ...(owner ? [{ label: "Actions", hidden: true }] : []),
              ]}
            />
            <tbody>
              {types.map((t) => {
                const mine = rooms.filter((r) => r.type_id === t.id).map((r) => r.number);
                return (
                  <tr key={t.id}>
                    <Cell>
                      <span className="font-semibold">{t.name}</span>
                      <span className="block text-sm text-muted">
                        For {t.sleeps} {t.sleeps === 1 ? "person" : "people"}
                      </span>
                    </Cell>
                    <Cell>
                      <span className="whitespace-nowrap">
                        {mine.length} {mine.length === 1 ? "room" : "rooms"}
                      </span>
                      <span className="block text-sm text-muted">{roomRuns(mine)}</span>
                    </Cell>
                    <Cell right className="font-semibold">
                      {money(t.price_minor, currency)}
                    </Cell>
                    <Cell right className="font-semibold">
                      {money(t.weekend_minor, currency)}
                    </Cell>
                    <Cell right className="font-semibold">
                      {t.day_use_minor ? money(t.day_use_minor, currency) : "No day use"}
                    </Cell>
                    {owner ? (
                      <Cell>
                        <div className="flex justify-end gap-2">
                          <FormDialog
                            size="sm"
                            trigger={
                              <>
                                Change<span className="sr-only"> {t.name}</span>
                              </>
                            }
                            title={`Change ${t.name}`}
                            description="New prices count for new bookings only."
                            action={saveRoomType}
                          >
                            <TypeFields type={t} weekend={rules.weekend_days} />
                          </FormDialog>
                          {mine.length === 0 ? (
                            <ConfirmAction
                              action={removeRoomType}
                              fields={{ id: t.id }}
                              triggerLabel={
                                <>
                                  Remove<span className="sr-only"> {t.name}</span>
                                </>
                              }
                              title={`Remove ${t.name}?`}
                              description="No room has this type. Old bookings keep its name."
                              confirmLabel="Remove"
                            />
                          ) : null}
                        </div>
                      </Cell>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </HotelTable>
        )}
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Panel
            id="seasons"
            title="Seasons"
            caption="A season changes the price of every night in it, and wins over the weekend price"
          >
            {seasons.length === 0 ? (
              <p className="text-ink-soft">No seasons yet. The prices above count all year.</p>
            ) : (
              <Lines>
                {seasons.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold wrap-anywhere">{s.name}</p>
                      <p className="text-sm text-muted">
                        {date(s.from_date)} to {date(s.until_date)}
                        {s.until_date < today ? ", past" : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">
                        {Math.abs(s.percent)}% {s.percent > 0 ? "more" : "less"}
                      </Badge>
                      {owner ? <SeasonButtons season={s} /> : null}
                    </div>
                  </li>
                ))}
              </Lines>
            )}
            {owner ? (
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add a season
                  </>
                }
                className="self-start"
                title="Add a season"
                description="For example a holiday, or the months with fewer guests."
                action={saveSeason}
              >
                <SeasonFields />
              </FormDialog>
            ) : null}
          </Panel>
          <Panel
            id="times"
            title="Times and rules"
            link={owner ? { href: "/settings?tab=times", label: "Change" } : undefined}
          >
            <Facts
              rows={[
                ["Check-in from", hour(rules.check_in_from)],
                ["Check-out until", hour(rules.check_out_until)],
                [
                  `Late check-out until ${hour(rules.late_until)}`,
                  rules.late_percent === 0 ? "Free" : `${rules.late_percent}% of a night`,
                ],
                [`After ${hour(rules.late_until)}`, "A full night"],
                [`Arrives before ${hour(rules.day_starts)}`, "Pays the night before"],
                [
                  "Free to cancel until",
                  rules.free_cancel_days === 1
                    ? "1 day before"
                    : `${rules.free_cancel_days} days before`,
                ],
                [
                  "Tax on rooms",
                  rules.tax_percent > 0 ? `${rules.tax_name}, ${rules.tax_percent}%` : "Off",
                ],
              ]}
            />
          </Panel>
        </div>
        <Panel
          id="extras"
          title="Extras"
          caption="What the front desk adds to a bill with one press"
        >
          {extras.length === 0 ? (
            <p className="text-ink-soft">
              Nothing yet. For example laundry, breakfast or a ride to the airport.
            </p>
          ) : (
            <Lines>
              {extras.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <p className="min-w-0 font-semibold wrap-anywhere">{e.name}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold tabular-nums">
                      {money(e.price_minor, currency)}
                    </span>
                    {owner ? (
                      <>
                        <FormDialog
                          size="sm"
                          trigger={
                            <>
                              Change<span className="sr-only"> {e.name}</span>
                            </>
                          }
                          title={`Change ${e.name}`}
                          description="Bills that already have it keep the old price."
                          action={saveExtra}
                        >
                          <ExtraFields extra={e} />
                        </FormDialog>
                        <ConfirmAction
                          action={removeExtra}
                          fields={{ id: e.id }}
                          triggerLabel={
                            <>
                              Remove<span className="sr-only"> {e.name}</span>
                            </>
                          }
                          title={`Remove ${e.name}?`}
                          description="Bills that already have it keep it."
                          confirmLabel="Remove"
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </Lines>
          )}
          {owner ? (
            <FormDialog
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  Add an extra
                </>
              }
              className="mt-4 self-start"
              title="Add an extra"
              description="With its price, for one."
              action={saveExtra}
              keepOpen
            >
              <ExtraFields />
            </FormDialog>
          ) : null}
        </Panel>
        {on.has("halls") ? <HallPrices owner={owner} currency={currency} /> : null}
        {rooms.length > 0 ? (
          <Panel id="rooms" title="Rooms" caption="The numbers on the doors, floor by floor">
            <div className="flex flex-col gap-5">
              {floors.map((f) => (
                <div key={f} className="flex flex-col gap-2">
                  <h3 className="text-[15px] font-semibold text-ink-soft">{floorName(f)}</h3>
                  <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {rooms
                      .filter((r) => r.floor === f)
                      .sort(byNumber)
                      .map((r) => (
                        <li
                          key={r.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border-strong/40 py-1.5 pr-1.5 pl-4"
                        >
                          <span className="min-w-0">
                            <span className="font-display text-lg font-bold">{r.number}</span>{" "}
                            <span className="text-sm text-muted">{named(r.type_id)}</span>
                          </span>
                          {owner ? <RoomButtons room={r} types={types} /> : null}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </Panel>
        ) : null}
        <Note icon={<Lock />}>
          New prices count for new bookings only. Bookings already made keep the price that was
          agreed.
        </Note>
      </div>
    </>
  );
}

function ExtraFields({ extra }: { extra?: { id: string; name: string; price_minor: number } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
      {extra ? <input type="hidden" name="id" value={extra.id} /> : null}
      <FormField name="name" label="Name" required>
        <Input defaultValue={extra?.name} maxLength={60} autoComplete="off" />
      </FormField>
      <FormField name="price" label="Price" required>
        <Input inputMode="decimal" defaultValue={major(extra?.price_minor)} autoComplete="off" />
      </FormField>
    </div>
  );
}

function TypeFields({ type: t, weekend }: { type?: RoomType; weekend: number[] }) {
  return (
    <>
      {t ? <input type="hidden" name="id" value={t.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <FormField name="name" label="Name" required>
          <Input defaultValue={t?.name} maxLength={40} autoComplete="off" />
        </FormField>
        <FormField name="sleeps" label="People" required>
          <Input type="number" inputMode="numeric" min={1} max={20} defaultValue={t?.sleeps ?? 2} />
        </FormField>
      </div>
      <FormField name="detail" label="What is in it" hint="Guests read this when they book.">
        <Input defaultValue={t?.detail ?? ""} maxLength={200} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField name="price" label="A night" required>
          <Input inputMode="decimal" defaultValue={major(t?.price_minor)} autoComplete="off" />
        </FormField>
        {weekend.length > 0 ? (
          <FormField name="weekend" label="Weekend night">
            <Input inputMode="decimal" defaultValue={major(t?.weekend_minor)} autoComplete="off" />
          </FormField>
        ) : null}
        <FormField name="day_use" label="Day use">
          <Input inputMode="decimal" defaultValue={major(t?.day_use_minor)} autoComplete="off" />
        </FormField>
      </div>
      <p className="text-sm text-muted">
        {weekend.length > 0 ? `Weekend nights are ${dayNames(weekend)}. ` : ""}
        Leave day use empty when this type is never given for some hours.
      </p>
    </>
  );
}

function TypeSelect({ types, value }: { types: RoomType[]; value?: string }) {
  return (
    <Select defaultValue={value ?? types[0]?.id}>
      {types.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </Select>
  );
}

function AddRooms({ types }: { types: RoomType[] }) {
  return (
    <FormDialog
      trigger={
        <>
          <BedDouble aria-hidden="true" />
          Add rooms
        </>
      }
      title="Add rooms"
      description="A whole floor at once: write 101-110 for ten rooms."
      action={addRooms}
    >
      <FormField name="type" label="Room type" required>
        <TypeSelect types={types} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <FormField name="numbers" label="Room numbers" hint="For example 101-110, 112" required>
          <Input autoComplete="off" />
        </FormField>
        <FormField name="floor" label="Floor" hint="0 is the ground" required>
          <Input type="number" inputMode="numeric" min={0} max={60} defaultValue={0} />
        </FormField>
      </div>
    </FormDialog>
  );
}

function RoomButtons({ room, types }: { room: Room; types: RoomType[] }) {
  return (
    <div className="flex">
      <FormDialog
        trigger={
          <>
            Change<span className="sr-only"> room {room.number}</span>
          </>
        }
        variant="ghost"
        size="sm"
        title={`Change room ${room.number}`}
        description="Bookings stay with the room."
        action={saveRoom}
      >
        <input type="hidden" name="id" value={room.id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField name="number" label="Room number" required>
            <Input defaultValue={room.number} maxLength={10} autoComplete="off" />
          </FormField>
          <FormField name="floor" label="Floor" hint="0 is the ground" required>
            <Input type="number" min={0} max={60} defaultValue={room.floor} />
          </FormField>
        </div>
        <FormField name="type" label="Room type" required>
          <TypeSelect types={types} value={room.type_id} />
        </FormField>
      </FormDialog>
      <ConfirmAction
        action={removeRoom}
        fields={{ id: room.id }}
        triggerVariant="ghost"
        triggerLabel={
          <>
            Remove<span className="sr-only"> room {room.number}</span>
          </>
        }
        title={`Remove room ${room.number}?`}
        description="For a room you no longer let. For a repair, close the room for some days instead. Old stays keep their room."
        confirmLabel="Remove the room"
      />
    </div>
  );
}

function SeasonFields({ season: s }: { season?: Season }) {
  return (
    <>
      {s ? <input type="hidden" name="id" value={s.id} /> : null}
      <FormField name="name" label="Name" required>
        <Input defaultValue={s?.name} maxLength={60} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="from" label="First night" required>
          <Input type="date" defaultValue={s?.from_date} />
        </FormField>
        <FormField name="until" label="Last night" required>
          <Input type="date" defaultValue={s?.until_date} />
        </FormField>
        <FormField name="percent" label="Percent" required>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={300}
            defaultValue={s ? Math.abs(s.percent) : undefined}
          />
        </FormField>
        <FormField name="direction" label="More or less than the usual price" required>
          <Select defaultValue={s && s.percent < 0 ? "less" : "more"}>
            <option value="more">More</option>
            <option value="less">Less</option>
          </Select>
        </FormField>
      </div>
    </>
  );
}

function SeasonButtons({ season: s }: { season: Season }) {
  return (
    <>
      <FormDialog
        size="sm"
        trigger={
          <>
            Change<span className="sr-only"> {s.name}</span>
          </>
        }
        title={`Change ${s.name}`}
        description="It counts for new bookings only."
        action={saveSeason}
      >
        <SeasonFields season={s} />
      </FormDialog>
      <ConfirmAction
        action={removeSeason}
        fields={{ id: s.id }}
        triggerLabel={
          <>
            Remove<span className="sr-only"> {s.name}</span>
          </>
        }
        title={`Remove ${s.name}?`}
        description="Bookings already made keep their price."
        confirmLabel="Remove"
      />
    </>
  );
}
