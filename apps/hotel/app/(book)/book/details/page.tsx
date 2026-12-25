import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BookFooter, BookPage } from "@/components/book-page";
import { SentIn } from "@/components/sent-in";
import { Tick } from "@/components/tick";
import { demoInstance } from "@/lib/demo";
import { addDays, fullDay, stayWords } from "@/lib/days";
import { getRooms, getWelcome } from "@/lib/online";
import { stayFrom, type StayParams, stayQuery } from "@/lib/stay";
import { book } from "../actions";

/** Step 3: who comes, and the deposit. */
export default async function BookDetails({ searchParams }: { searchParams: Promise<StayParams> }) {
  const [hotel, params] = await Promise.all([getWelcome(), searchParams]);
  const stay = stayFrom(params);
  if (!hotel.open || !stay) redirect("/book");
  const rooms = await getRooms(stay);
  const room = "message" in rooms ? undefined : rooms.find((r) => r.id === params.type);
  const other = `/book/rooms?${stayQuery(stay, params.type)}`;
  const back = { href: other, label: "Back to the rooms" };
  if (!room)
    return (
      <BookPage hotel={hotel.org_name} step={2} back={back} title="This room is gone">
        <Alert tone="warning">Somebody just took the last one. Please choose another room.</Alert>
        <Link href={other} className={buttonVariants({ variant: "accent", size: "lg" })}>
          See the other rooms
        </Link>
      </BookPage>
    );
  const free = addDays(stay.from, -hotel.free_cancel_days);
  const paying = hotel.pay_to !== null;
  const demo = demoInstance() !== null;
  return (
    <BookPage
      hotel={hotel.org_name}
      step={3}
      back={back}
      title={paying ? "Your name and deposit" : "Your name"}
      lead={`${room.name}, ${stayWords(stay.from, stay.until)}, ${money(room.total_minor, hotel.currency)}`}
    >
      <ActionForm
        action={book}
        resetOnSuccess={false}
        aria-label="Your booking"
        className="flex-1 gap-5"
      >
        {/* Made once for this page, so pressing twice gives one booking. */}
        <input type="hidden" name="id" value={crypto.randomUUID()} />
        <input type="hidden" name="type" value={room.id} />
        <input type="hidden" name="from" value={stay.from} />
        <input type="hidden" name="until" value={stay.until} />
        <input type="hidden" name="adults" value={stay.adults} />
        <input type="hidden" name="children" value={stay.children} />
        <FormField name="name" label="Your name" required>
          <Input autoComplete="name" className="min-h-13" maxLength={120} />
        </FormField>
        <FormField
          name="phone"
          label="Phone or WhatsApp"
          required
          hint={
            demo
              ? "This is a demo: other visitors can see the name you type. Your number is not kept."
              : undefined
          }
        >
          <Input type="tel" autoComplete="tel" className="min-h-13" maxLength={30} />
        </FormField>
        {paying ? (
          <section
            aria-labelledby="deposit"
            className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="deposit" className="font-display text-lg font-bold">
                Send the deposit
              </h2>
              <p className="text-right font-display text-xl font-extrabold whitespace-nowrap">
                {money(room.deposit_minor, hotel.currency)}
                {room.deposit_lrd ? (
                  <span className="block font-sans text-[15px] font-semibold text-ink-soft">
                    or {money(room.deposit_lrd, "LRD")}
                  </span>
                ) : null}
              </p>
            </div>
            <p className="text-ink-soft">
              To <strong className="text-ink">{hotel.pay_to}</strong>. This is the first night. You
              pay the rest at the hotel.
            </p>
            {demo ? (
              <Alert tone="warning">In this demo, send nothing: type any number.</Alert>
            ) : null}
            <FormField
              name="reference"
              label="Number in the money message"
              hint={`It is in the SMS after you sent the money. Not sent yet? Leave it empty: we hold the room for ${hotel.hold_hours} hours.`}
            >
              <Input autoComplete="off" className="min-h-13" maxLength={60} />
            </FormField>
            <SentIn
              usual={hotel.currency}
              usd={money(room.deposit_minor, hotel.currency)}
              lrd={room.deposit_lrd ? money(room.deposit_lrd, "LRD") : null}
            />
          </section>
        ) : null}
        <FormField name="note" label="Anything we should know?" hint="For example when you arrive.">
          <Input className="min-h-13" maxLength={300} />
        </FormField>
        <Tick name="messages" label="You may write to me about my stay" />
        <p className="text-[15px] text-ink-soft">
          {!paying
            ? "If you cannot come, please cancel on this phone, so that somebody else can have the room."
            : hotel.today <= free
              ? `Free to cancel until ${fullDay(free)}. After that the deposit is kept.`
              : "You arrive soon, so the deposit is kept if you cancel."}
        </p>
        <BookFooter>
          <SubmitButton variant="accent" size="lg" pendingLabel="Booking...">
            Book the room
          </SubmitButton>
        </BookFooter>
      </ActionForm>
    </BookPage>
  );
}
