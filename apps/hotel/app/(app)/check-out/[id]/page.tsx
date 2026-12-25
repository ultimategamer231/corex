import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Banknote, FileText, LogOut, SprayCan } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BillFacts } from "@/components/bill-parts";
import { Back, Note } from "@/components/bits";
import { must } from "@/lib/action";
import { getBill } from "@/lib/bill";
import { clockTime } from "@/lib/board";
import { addDays, fullDay } from "@/lib/days";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { chargeLate, checkOut } from "../../bills/actions";

export const metadata: Metadata = { title: "Check out" };

export default async function CheckOutPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const room = await supabase
    .from("booking_rooms")
    .select("id, booking_id, guest_name, status, until_date, day_use, rooms (number)")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!room) notFound();
  if (room.status !== "in") redirect(`/bookings/${room.booking_id}`);
  const [billId, others, today, { timezone }, lateRows] = await Promise.all([
    supabase.from("bills").select("id").eq("booking_id", room.booking_id).single().then(rows),
    supabase
      .from("booking_rooms")
      .select("id", { count: "exact", head: true })
      .eq("booking_id", room.booking_id)
      .neq("id", id)
      .in("status", ["booked", "in"]),
    getToday(),
    getSettings(),
    supabase.rpc("late_fee", { p_id: id }).then(must),
  ]);
  const bill = await getBill(billId.id);
  if (!bill) notFound();
  const c = bill.currency;
  const name = room.guest_name ?? bill.guest_name;
  const late = lateRows[0];
  const balance = bill.balance_minor ?? 0;
  const last = (others.count ?? 0) === 0;
  const open = last && balance > 0;
  const office = memberHas(member, OFFICE);
  const early = !room.day_use && room.until_date > addDays(today, 0);
  const { paid } = await searchParams;
  return (
    <>
      <Back href={`/bookings/${room.booking_id}`}>Booking</Back>
      <PageHeader
        title={`Check out ${name}`}
        description={`Room ${room.rooms.number}, ${fullDay(today)}, ${clockTime(new Date(), timezone)}`}
      />
      {paid ? (
        <Alert tone="success" className="mb-6 w-full">
          Payment {paid} is on the bill.
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          {late ? (
            <Panel id="late" title={late.what}>
              <div className="flex flex-col gap-3">
                <p className="text-[15px] text-ink-soft">
                  By the rules of the house this costs{" "}
                  <strong className="text-ink">{money(late.amount_minor, c)}</strong>. Add it, or
                  write down below why it is free.
                </p>
                <ActionForm action={chargeLate}>
                  <input type="hidden" name="id" value={id} />
                  <SubmitButton variant="secondary" className="self-start">
                    Add {money(late.amount_minor, c)} to the bill
                  </SubmitButton>
                </ActionForm>
              </div>
            </Panel>
          ) : null}
          {open ? (
            <Alert tone="warning" className="w-full">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  <strong>{money(balance, c)} is not paid.</strong>{" "}
                  {office
                    ? "Take the payment, or write down why the guest can leave."
                    : "Take the payment first. Only the Manager or the Owner can let the guest leave without."}
                </span>
                <Link
                  href={`/bills/${bill.id}/pay?leaving=${id}`}
                  className={buttonVariants({ variant: office ? "secondary" : "accent" })}
                >
                  <Banknote aria-hidden="true" />
                  Take a payment
                </Link>
              </span>
            </Alert>
          ) : null}
          {last && balance < 0 ? (
            <Alert tone="warning" className="w-full">
              The guest has paid {money(-balance, c)} too much. Open the bill and press &quot;Give
              money back&quot;.
            </Alert>
          ) : null}
          {open && !office ? null : (
            <Panel id="out" title={open ? "Let the guest leave with an open bill" : "Leaving"}>
              <ActionForm action={checkOut} aria-label="Check out" resetOnSuccess={false}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="booking" value={room.booking_id} />
                {early ? (
                  <p className="text-[15px] text-ink-soft">
                    The guest leaves before {fullDay(room.until_date)}. Nights that are not on the
                    bill yet are free for others, and are not paid.
                  </p>
                ) : null}
                {last ? null : (
                  <p className="text-[15px] text-ink-soft">
                    Other rooms of this booking stay. The bill is paid when the last one leaves.
                  </p>
                )}
                {late ? (
                  <FormField name="late_free" label="Why is the late check-out free?">
                    <Input maxLength={300} autoComplete="off" />
                  </FormField>
                ) : null}
                {open ? (
                  <>
                    <FormField
                      name="open_reason"
                      label="Why?"
                      hint="Your name, the time and the reason are kept"
                      required
                    >
                      <Input maxLength={300} autoComplete="off" />
                    </FormField>
                    <FormField name="pay_by" label="Pays on" className="md:max-w-60" required>
                      <Input type="date" min={today} />
                    </FormField>
                  </>
                ) : null}
                <SubmitButton variant={open ? "primary" : "accent"} className="self-start">
                  <LogOut aria-hidden="true" />
                  Check out{open ? ` with ${money(balance, c)} open` : ""}
                </SubmitButton>
              </ActionForm>
            </Panel>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="bill" title="Bill" link={{ href: `/bills/${bill.id}`, label: "Open bill" }}>
            <BillFacts bill={early ? { ...bill, coming_minor: 0 } : bill} />
            <a
              href={`/bills/${bill.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary", className: "mt-4 w-full" })}
            >
              <FileText aria-hidden="true" />
              Print the bill
            </a>
          </Panel>
          <Note icon={<SprayCan />}>
            After check-out room {room.rooms.number} is on the housekeeper&apos;s phone.
          </Note>
        </div>
      </div>
    </>
  );
}
