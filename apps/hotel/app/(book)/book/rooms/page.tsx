import { money } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookFooter, BookPage, CallUs } from "@/components/book-page";
import { SubmitStep } from "@/components/submit-step";
import { nightsBetween, nightWords, stayWords } from "@/lib/days";
import { getRooms, getWelcome } from "@/lib/online";
import { peopleWords, stayFrom, type StayParams, stayQuery } from "@/lib/stay";

/** Step 2: free room types with the whole price, and nothing about the house (HOT-11). */
export default async function BookRooms({ searchParams }: { searchParams: Promise<StayParams> }) {
  const [hotel, params] = await Promise.all([getWelcome(), searchParams]);
  const stay = stayFrom(params);
  if (!hotel.open || !stay) redirect("/book");
  const rooms = await getRooms(stay);
  const back = { href: `/book?${stayQuery(stay)}`, label: "Back to the days" };
  const lead = `${stayWords(stay.from, stay.until)}, ${peopleWords(stay)}`;
  if ("message" in rooms || rooms.length === 0)
    return (
      <BookPage hotel={hotel.org_name} step={2} back={back} title="No room found" lead={lead}>
        <CallUs phone={hotel.phone}>
          {"message" in rooms
            ? rooms.message
            : stay.adults + stay.children > (hotel.sleeps ?? 0)
              ? `Our largest room is for ${hotel.sleeps} people. Book two rooms, one after the other, or ask us.`
              : "We have no free room for these days and this number of people."}
        </CallUs>
        <BookFooter>
          <Link href={back.href} className={buttonVariants({ variant: "accent", size: "lg" })}>
            Choose other days
          </Link>
        </BookFooter>
      </BookPage>
    );
  const nights = nightWords(nightsBetween(stay.from, stay.until));
  const chosen = rooms.find((r) => r.id === params.type) ?? rooms[0];
  return (
    <BookPage hotel={hotel.org_name} step={2} back={back} title="Choose a room" lead={lead}>
      <Form action="/book/details" className="flex flex-1 flex-col gap-5" aria-label="Rooms">
        <input type="hidden" name="from" value={stay.from} />
        <input type="hidden" name="until" value={stay.until} />
        <input type="hidden" name="adults" value={stay.adults} />
        <input type="hidden" name="children" value={stay.children} />
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">Room type</legend>
          {rooms.map((r) => (
            <label
              key={r.id}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-background px-4 py-4 has-checked:border-primary has-checked:bg-tint has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name="type"
                value={r.id}
                defaultChecked={r === chosen}
                className="size-6 shrink-0 accent-primary focus-visible:outline-none"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-lg leading-snug font-bold">{r.name}</span>
                {r.detail ? (
                  <span className="block text-[15px] text-ink-soft">{r.detail}</span>
                ) : null}
                <span className="block text-[15px] text-ink-soft">
                  Up to {r.sleeps} {r.sleeps === 1 ? "person" : "people"}
                </span>
                <span
                  className={
                    r.left === null
                      ? "block text-[15px] text-ink-soft"
                      : "block text-[15px] font-semibold text-warning"
                  }
                >
                  {r.left === null ? "Available" : r.left === 1 ? "The last one" : `${r.left} left`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-lg font-bold tabular-nums">
                  {money(r.total_minor, hotel.currency)}
                </span>
                <span className="block text-sm text-ink-soft">{nights}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <BookFooter>
          <SubmitStep>Go on with this room</SubmitStep>
        </BookFooter>
      </Form>
    </BookPage>
  );
}
