import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Lines, Tile } from "@/components/bits";
import { WORK_ICON } from "@/components/offline/words";
import { clockTime } from "@/lib/board";
import { shortDay } from "@/lib/days";
import type { Work } from "@/lib/offline/types";
import { isWorkKind } from "@/lib/offline/work";
import { type Look, workWords } from "@/lib/offline/words";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles, type Session } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { retryEntry, settleEntry } from "./actions";

export const metadata: Metadata = { title: "Needs attention" };

type Entry = { id: string; kind: string; payload: unknown; new_booking: string | null };
type Payload = Record<string, unknown>;
const text = (e: Entry, key: string) => {
  const value = (e.payload as Payload)[key];
  return typeof value === "string" ? value : null;
};

/** The names behind the ids in the entries. */
async function lookup(supabase: Session["supabase"], entries: Entry[], currency: Look["currency"]) {
  const ids = [
    ...new Set(
      entries.flatMap((e) => [text(e, "booking"), e.new_booking]).filter((x) => x !== null),
    ),
  ];
  const [rooms, extras, bookings, bills] = await Promise.all([
    supabase.from("rooms").select("id, number").limit(1000).then(rows),
    supabase.from("extras").select("id, name").limit(1000).then(rows),
    ids.length === 0
      ? []
      : supabase.from("bookings").select("id, guests (name)").in("id", ids).then(rows),
    ids.length === 0
      ? []
      : supabase
          .from("bill_list")
          .select("booking_id, room_numbers")
          .in("booking_id", ids)
          .then(rows),
  ]);
  const names = new Map(bookings.map((b) => [b.id, b.guests.name]));
  // The guest was written down in another entry that waits too.
  for (const e of entries) {
    const booking = text(e, "booking");
    const name = text(e, "name");
    if (booking && name && !names.has(booking)) names.set(booking, name);
  }
  const stays = [...new Set(entries.map((e) => text(e, "stay")).filter((s) => s !== null))];
  const signed =
    stays.length === 0
      ? []
      : await supabase
          .from("booking_rooms")
          .select("id, rooms (number)")
          .in("id", stays)
          .then(rows);
  const look: Look = {
    room: (id) => rooms.find((r) => r.id === id)?.number ?? "",
    guest: (booking) => ({
      name: names.get(booking) ?? "Guest",
      room: bills.find((b) => b.booking_id === booking)?.room_numbers ?? "",
    }),
    stay: (id) => signed.find((s) => s.id === id)?.rooms.number,
    extra: (id) => extras.find((x) => x.id === id)?.name,
    currency,
  };
  return { look, known: new Set(bookings.map((b) => b.id)) };
}

export default async function AttentionPage() {
  const { supabase } = await requireRoles(OFFICE);
  const list = supabase.from("desk_entries").select("*");
  const [open, settled, { timezone, baseCurrency }, nameOf, computers] = await Promise.all([
    list.eq("state", "attention").order("happened_at").order("id").limit(200).then(rows),
    supabase
      .from("desk_entries")
      .select("*")
      .eq("state", "settled")
      .order("settled_at", { ascending: false })
      .limit(30)
      .then(rows),
    getSettings(),
    staffNames(supabase),
    supabase.rpc("computers").then(rows),
  ]);
  const { look, known } = await lookup(supabase, [...open, ...settled], baseCurrency);
  const missing = computers.filter((c) => c.missing.length > 0);
  const line = (e: (typeof open)[number]) => {
    const words = isWorkKind(e.kind)
      ? workWords({ kind: e.kind, data: e.payload } as unknown as Work, look)
      : { title: e.kind, detail: "" };
    const booking = [e.new_booking, text(e, "booking")].find((b) => b && known.has(b));
    return (
      <div className="flex min-w-0 gap-3">
        <Tile tone={e.state === "attention" ? "warn" : "mute"}>
          {isWorkKind(e.kind) ? WORK_ICON[e.kind] : null}
        </Tile>
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{words.title}</p>
          <p className="text-sm text-ink-soft">
            {words.detail}. {nameOf(e.user_id)}, {shortDay(e.happened_at.slice(0, 10))} at{" "}
            {clockTime(e.happened_at, timezone)}
          </p>
          {e.problem ? <p className="mt-1 text-[15px] wrap-anywhere">{e.problem}</p> : null}
          {booking ? (
            <Link
              href={`/bookings/${booking}`}
              className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
            >
              Open the booking<span className="sr-only"> of {look.guest(booking).name}</span>
            </Link>
          ) : null}
        </div>
      </div>
    );
  };
  return (
    <>
      <PageHeader
        title="Needs attention"
        description="Work that was done without internet and that somebody has to look at"
      />
      <div className="flex flex-col gap-6">
        {missing.map((c) => (
          <Alert key={c.id} tone="warning" className="w-full">
            <strong>
              {c.missing.length === 1 ? "A receipt is" : `${c.missing.length} receipts are`}{" "}
              missing.
            </strong>{" "}
            {c.name} wrote{" "}
            {c.missing.map((n) => `D${c.number}-${String(n).padStart(4, "0")}`).join(", ")}, and{" "}
            {c.missing.length === 1 ? "it" : "they"} never arrived here.{" "}
            {c.waiting > 0
              ? `The computer still has ${c.waiting} to send. Connect it to the internet.`
              : "Ask who took the money, and look at the paper receipts."}
          </Alert>
        ))}
        {open.length === 0 ? (
          <EmptyState
            icon={<CircleCheck />}
            title="Nothing needs you"
            description="When something done without internet does not fit any more, for example two guests in one room, it waits here for you."
          />
        ) : (
          <Panel id="open" title="Waiting for you">
            <Lines>
              {open.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col justify-between gap-3 py-4 md:flex-row md:items-start"
                >
                  {line(e)}
                  <div className="flex shrink-0 flex-wrap items-start gap-2 max-md:pl-14">
                    {e.applied ? (
                      <ActionForm action={settleEntry} className="gap-2">
                        <input type="hidden" name="id" value={e.id} />
                        <SubmitButton size="sm">I have looked at it</SubmitButton>
                      </ActionForm>
                    ) : (
                      <>
                        <ActionForm action={retryEntry} className="gap-2">
                          <input type="hidden" name="id" value={e.id} />
                          <SubmitButton size="sm">Try again</SubmitButton>
                        </ActionForm>
                        <ConfirmAction
                          action={settleEntry}
                          fields={{ id: e.id }}
                          triggerLabel="Done another way"
                          variant="primary"
                          title="Done another way?"
                          description="This line is not used. Do what is needed yourself first, for example check the guest in to another room."
                          reasonLabel="What did you do instead?"
                          confirmLabel="Done"
                        />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </Lines>
          </Panel>
        )}
        {settled.length > 0 ? (
          <Panel id="settled" title="Looked at" caption="The last 30">
            <Lines>
              {settled.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 py-4">
                  <div className="min-w-0">
                    {line(e)}
                    <p className="mt-1 pl-14 text-sm text-ink-soft">
                      {nameOf(e.settled_by)}
                      {e.settled_note ? `: ${e.settled_note}` : ""}
                    </p>
                  </div>
                  <Badge variant={e.applied ? "brand" : "neutral"}>
                    {e.applied ? "In the system" : "Done another way"}
                  </Badge>
                </li>
              ))}
            </Lines>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
