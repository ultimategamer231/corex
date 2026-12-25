import { formatPhone } from "@corex/core/phone";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { cleanSearch, phonePart } from "@corex/product/search";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { BookOpenCheck, CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Find } from "@/components/find";
import { Pills } from "@/components/pills";
import { StateBadge } from "@/components/state-badge";
import { Cell, Head, HotelTable } from "@/components/table";
import { isShow, SHOW, type Show } from "@/lib/bookings";
import { stayWords } from "@/lib/days";
import { must } from "@/lib/action";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { HotelDb } from "@/lib/supabase";

export const metadata: Metadata = { title: "Bookings" };

type Params = { q?: string; show?: string; page?: string };

/** One list of bookings; with `search` it looks everywhere. */
function listOf(supabase: HotelDb, show: Show, search: string) {
  let query = supabase.from("booking_list").select("*", { count: "exact" });
  if (search) {
    const phone = phonePart(search);
    return query.or(
      phone
        ? `guest_phone.ilike.*${phone}*,number.ilike.*${phone}*`
        : `guest_name.ilike.*${search}*,number.ilike.*${search}*`,
    );
  }
  if (show === "coming") query = query.eq("status", "booked").is("hold_until", null);
  else if (show === "waiting") query = query.eq("status", "booked").not("hold_until", "is", null);
  else if (show === "in") query = query.eq("status", "in");
  else if (show === "past") query = query.eq("status", "out");
  else query = query.in("status", ["cancelled", "no_show"]);
  return query;
}

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase } = await requireRoles(DESK);
  const params = await searchParams;
  const show: Show = isShow(params.show) ? params.show : "coming";
  const search = cleanSearch(params.q ?? "");
  const page = pageFrom(params.page);
  must(await supabase.rpc("catch_up"));
  const newest = search || show === "past" || show === "cancelled";
  const [{ baseCurrency }, result, ...counts] = await Promise.all([
    getSettings(),
    listOf(supabase, show, search)
      .order("from_date", { ascending: !newest })
      .order("number")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    ...(Object.keys(SHOW) as Show[]).map(async (key) => {
      const { count, error } = await listOf(supabase, key, "").limit(1);
      if (error) throw new Error(error.message);
      return count ?? 0;
    }),
  ]);
  const bookings = rows(result);
  const link = (p: Params) =>
    `/bookings?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString()}`;
  return (
    <>
      <PageHeader
        title="Bookings"
        description="Rooms are taken from the moment a booking is saved"
        actions={
          <Link href="/bookings/new" className={buttonVariants({ variant: "accent" })}>
            <CalendarPlus aria-hidden="true" />
            New booking
          </Link>
        }
      />
      <div className="mb-5 flex flex-col gap-4">
        <Find label="Guest, phone or booking number" value={params.q ?? ""} />
        {search ? (
          <p className="text-[15px] text-ink-soft">
            {result.count ?? 0} found for <strong>{params.q}</strong>, in all bookings.{" "}
            <Link href="/bookings" className="font-semibold text-primary underline">
              Show the coming ones
            </Link>
          </p>
        ) : (
          <Pills
            label="Show"
            items={(Object.keys(SHOW) as Show[]).map((key, i) => ({
              href: link({ show: key }),
              label: SHOW[key],
              count: counts[i],
              active: key === show,
            }))}
          />
        )}
      </div>
      {bookings.length === 0 ? (
        <EmptyState
          icon={<BookOpenCheck />}
          title={search ? "Nothing found" : "No bookings here"}
          description={
            search
              ? "Try the last name, a part of the phone number or the booking number."
              : "Bookings appear in this list by themselves."
          }
        />
      ) : (
        <>
          <HotelTable label="Bookings" className="hidden md:block">
            <Head
              columns={["Guest", "Stay", "Rooms", { label: "Agreed price", right: true }, "Status"]}
            />
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <Cell>
                    <Link
                      href={`/bookings/${b.id}`}
                      className="inline-flex min-h-11 min-w-32 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {b.guest_name}
                    </Link>
                    <p className="-mt-2 text-sm text-muted">
                      {b.number}
                      {b.source === "online" ? ", booking page" : ""}
                    </p>
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {stayWords(b.from_date ?? "", b.until_date ?? "", b.day_use ?? false)}
                  </Cell>
                  <Cell>
                    <span className="font-semibold">{b.room_numbers}</span>
                    <span className="block text-sm text-muted">{b.types}</span>
                  </Cell>
                  <Cell right>{money(b.total_minor, baseCurrency)}</Cell>
                  <Cell>
                    <StateBadge status={b.status} holdUntil={b.hold_until} />
                  </Cell>
                </tr>
              ))}
            </tbody>
          </HotelTable>
          <CardList label="Bookings">
            {bookings.map((b) => (
              <CardListItem
                key={b.id}
                title={
                  <Link
                    href={`/bookings/${b.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {b.guest_name}
                  </Link>
                }
                badge={<StateBadge status={b.status} holdUntil={b.hold_until} />}
              >
                <span>{stayWords(b.from_date ?? "", b.until_date ?? "", b.day_use ?? false)}</span>
                <span>
                  {b.rooms === 1 ? "Room" : "Rooms"} {b.room_numbers}
                </span>
                <span>{b.number}</span>
                {b.guest_phone ? <span>{formatPhone(b.guest_phone)}</span> : null}
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            page={page}
            total={result.count ?? 0}
            hrefFor={(p) => link({ q: params.q, show: params.show, page: String(p) })}
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
