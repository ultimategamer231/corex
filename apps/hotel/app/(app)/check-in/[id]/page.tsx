import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Check, KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { Back, Facts, Lines } from "@/components/bits";
import { IdFields } from "@/components/id-fields";
import { MoveDialog } from "@/components/move-dialog";
import { StateButton } from "@/components/state-button";
import { must } from "@/lib/action";
import { notReady } from "@/lib/board";
import { getBoard } from "@/lib/board-data";
import { stayWords } from "@/lib/days";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { getOffers } from "../../bookings/offers";
import { checkIn } from "../../house-actions";

export const metadata: Metadata = { title: "Check in" };

export default async function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [booking, today, board, { baseCurrency }, { on }] = await Promise.all([
    supabase.from("booking_list").select("*").eq("id", id).maybeSingle().then(rows),
    getToday(),
    getBoard(),
    getSettings(),
    getFeatures(),
  ]);
  if (!booking) notFound();
  const waiting = board.filter((r) => r.next_booking === id);
  // Everybody is in, or it is not their day: the booking says what is going on.
  if (waiting.length === 0) redirect(`/bookings/${id}`);
  const offers = await Promise.all(
    waiting.map((r) =>
      getOffers(
        r.next_from ?? today,
        r.next_day_use ? (r.next_from ?? today) : (r.next_until ?? today),
        r.next_day_use ?? false,
        booking.company_id ?? "",
      ),
    ),
  );
  const ready = waiting.filter((r) => notReady(r) === null);
  const all = ready.length === waiting.length;
  return (
    <>
      <AutoRefresh />
      <Back href="/today">Front desk</Back>
      <PageHeader
        title={`Check in ${booking.guest_name}`}
        description={`Booking ${booking.number}, ${stayWords(
          booking.from_date ?? "",
          booking.until_date ?? "",
          booking.day_use ?? false,
        )}`}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="rooms" title={waiting.length === 1 ? "The room" : "The rooms"}>
            <Lines>
              {waiting.map((r, i) => {
                const why = notReady(r);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
                    <span className="w-14 font-display text-xl font-bold">{r.number}</span>
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block font-semibold">{r.type_name}</span>
                      <span className="block text-[15px] text-ink-soft">{r.next_guest}</span>
                    </span>
                    <Badge variant={why ? "warning" : "brand"}>{why ?? "Ready"}</Badge>
                    <span className="flex flex-wrap gap-2">
                      {why && !r.stay_id ? (
                        <StateButton room={r.id} state="clean" size="sm">
                          <Check aria-hidden="true" />
                          It is clean<span className="sr-only"> room {r.number}</span>
                        </StateButton>
                      ) : null}
                      {why && r.stay_booking ? (
                        <Link
                          href={`/bookings/${r.stay_booking}`}
                          className={buttonVariants({ variant: "secondary", size: "sm" })}
                        >
                          Open the last guest
                        </Link>
                      ) : null}
                      <MoveDialog
                        id={r.next_id ?? ""}
                        number={r.number}
                        guest={r.next_guest ?? ""}
                        offers={offers[i] ?? []}
                        here={false}
                      />
                    </span>
                  </li>
                );
              })}
            </Lines>
          </Panel>
          <Panel id="in" title="Give the key">
            <ActionForm action={checkIn} aria-label="Check in" resetOnSuccess={false}>
              <input type="hidden" name="booking" value={id} />
              <input type="hidden" name="guest" value={booking.guest_id} />
              {on.has("id_numbers") ? <IdFields /> : null}
              {all ? null : (
                <p className="text-[15px] text-ink-soft">
                  {ready.length === 0
                    ? "Check-in opens as soon as the room is clean and empty. Or move the guest to another room."
                    : "Some rooms are not ready. You can already check in the others, one by one."}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {all ? (
                  <SubmitButton variant="accent">
                    <KeyRound aria-hidden="true" />
                    Check in{waiting.length > 1 ? ` all ${waiting.length} rooms` : ""}
                  </SubmitButton>
                ) : (
                  ready.map((r) => (
                    <SubmitButton key={r.id} name="room" value={r.next_id ?? ""} variant="primary">
                      <KeyRound aria-hidden="true" />
                      Check in to room {r.number}
                    </SubmitButton>
                  ))
                )}
                {ready.length === 0 ? (
                  <SubmitButton variant="accent" disabled>
                    <KeyRound aria-hidden="true" />
                    Check in
                  </SubmitButton>
                ) : null}
              </div>
            </ActionForm>
          </Panel>
        </div>
        <Panel
          id="booking"
          title="Booking"
          link={{ href: `/bookings/${id}`, label: "Open booking" }}
        >
          <Facts
            rows={[
              [
                "Guests",
                `${booking.adults + booking.children} ${booking.adults + booking.children === 1 ? "person" : "people"}`,
              ],
              ["Agreed price", money(booking.total_minor, baseCurrency)],
              ...(booking.company_name
                ? ([["Who pays", `${booking.company_name}, see the booking`]] as [string, string][])
                : []),
              ...(booking.note ? ([["Note", booking.note]] as [string, string][]) : []),
            ]}
          />
        </Panel>
      </div>
    </>
  );
}
