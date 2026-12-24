import { formatPhone } from "@corex/core/phone";
import { date, todayIso } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Download, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Stamps } from "@/components/stamps";
import { Stars } from "@/components/stars";
import { type GuestRow, guestQuery, isShow, nextReward, SHOW } from "@/lib/guests";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Guests" };

type Params = { q?: string; show?: string; page?: string };

export default async function GuestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q : "";
  const show = isShow(params.show) ? params.show : "all";
  const page = pageFrom(params.page);
  const today = todayIso(settings.timezone);
  const { data, count, error } = await guestQuery(supabase, { search, show, today }).range(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE - 1,
  );
  // A page past the end is an empty list, not a fault.
  if (error && error.code !== "PGRST103") throw new Error(error.message);
  const guests = (data ?? []) as GuestRow[];
  const total = count ?? 0;
  const filtered = search !== "" || show !== "all";
  const reward = (g: GuestRow) => nextReward(g, settings.baseCurrency, words);
  return (
    <>
      <PageHeader
        title="Guests"
        description={`${total.toLocaleString("en-US")} ${total === 1 ? "guest" : "guests"}${filtered ? " found" : ""}`}
        actions={
          <>
            <a
              href="/reports/export?report=guests&format=xlsx"
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download aria-hidden="true" />
              Excel
            </a>
            <Link href="/stamp/new" className={buttonVariants({ variant: "primary" })}>
              <UserPlus aria-hidden="true" />
              Add a guest
            </Link>
          </>
        }
      />
      <form className="mb-5 flex flex-wrap items-end gap-3" aria-label="Find guests">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
          <Label htmlFor="q">Name, code or phone number</Label>
          <Input id="q" name="q" type="search" defaultValue={search} />
        </div>
        <div className="flex w-60 max-w-full flex-col gap-1.5">
          <Label htmlFor="show">Show</Label>
          <Select id="show" name="show" defaultValue={show}>
            {Object.entries(SHOW).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
      {guests.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={filtered ? "Nobody found" : "No guests yet"}
          description={
            filtered
              ? "Try another name, or show all guests."
              : "They appear here as soon as they scan a QR code and join."
          }
          action={
            filtered ? (
              <Link href="/guests" className={buttonVariants({ variant: "secondary" })}>
                Show all guests
              </Link>
            ) : (
              <Link href="/tables" className={buttonVariants({ variant: "primary" })}>
                Print the QR codes
              </Link>
            )
          }
        />
      ) : (
        <>
          <TableScroll label="Guests" className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  <Th>Guest</Th>
                  <Th>Stamps</Th>
                  <Th>Next reward</Th>
                  <Th>Last {words.visit}</Th>
                  <Th>Rating</Th>
                  <Th>Messages</Th>
                </tr>
              </thead>
              <tbody>
                {guests.map((g) => (
                  <tr key={g.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Initials name={g.name} />
                        <div className="min-w-0">
                          <Link
                            href={`/guests/${g.id}`}
                            className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {g.name}
                          </Link>
                          <p className="-mt-2 text-sm whitespace-nowrap text-muted">
                            {g.phone ? formatPhone(g.phone) : g.code}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <Stamps stamps={g.stamps} size={g.card_size} />
                    </Td>
                    <Td className={g.next_in === 1 ? "font-semibold text-primary-dark" : undefined}>
                      {reward(g)}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {g.last_visit ? date(g.last_visit) : "None yet"}
                    </Td>
                    <Td>
                      <Stars value={g.last_stars} />
                    </Td>
                    <Td>
                      <Badge variant={g.consent ? "brand" : "neutral"}>
                        {g.consent ? "Agreed" : "Said no"}
                      </Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
          <CardList label="Guests">
            {guests.map((g) => (
              <CardListItem
                key={g.id}
                title={
                  <Link
                    href={`/guests/${g.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {g.name}
                  </Link>
                }
                badge={
                  <span className="text-sm font-semibold tabular-nums">
                    {g.stamps} of {g.card_size}
                  </span>
                }
              >
                <span>{reward(g)}</span>
                <span>{g.last_visit ? date(g.last_visit) : `No ${words.visit} yet`}</span>
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            className="mt-5"
            page={page}
            total={total}
            hrefFor={(p) =>
              `/guests?${new URLSearchParams({ ...(search ? { q: search } : {}), show, page: String(p) }).toString()}`
            }
          />
        </>
      )}
    </>
  );
}
