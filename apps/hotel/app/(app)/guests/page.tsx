import { formatPhone } from "@corex/core/phone";
import { rows } from "@corex/product/queries";
import { cleanSearch, phonePart } from "@corex/product/search";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Find } from "@/components/find";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable } from "@/components/table";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { saveGuest } from "./actions";
import { GuestFields } from "./guest-fields";

export const metadata: Metadata = { title: "Guests" };

type Params = { q?: string; page?: string };

export default async function GuestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase } = await requireRoles(DESK);
  const params = await searchParams;
  const search = cleanSearch(params.q ?? "");
  const page = pageFrom(params.page);
  let query = supabase.from("guests").select("id, name, phone, email, note", { count: "exact" });
  if (search) {
    const phone = phonePart(search);
    query = phone ? query.ilike("phone", `%${phone}%`) : query.ilike("name", `%${search}%`);
  }
  const result = await query
    .order("name")
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const guests = rows(result);
  return (
    <>
      <PageHeader
        title="Guests"
        description="Everybody who booked or stayed here"
        actions={
          <FormDialog
            trigger={
              <>
                <UserPlus aria-hidden="true" />
                Add a guest
              </>
            }
            title="Add a guest"
            description="A new booking adds its guest by itself."
            action={saveGuest}
          >
            <GuestFields />
          </FormDialog>
        }
      />
      <div className="mb-5">
        <Find label="Name or phone" value={params.q ?? ""} />
      </div>
      {guests.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={search ? "Nobody found" : "No guests yet"}
          description={
            search
              ? "Try the last name, or a part of the phone number."
              : "The guest of every booking is kept here, so the next booking is quicker."
          }
        />
      ) : (
        <>
          <HotelTable label="Guests" className="hidden md:block">
            <Head columns={["Name", "Phone", "Email", "To know"]} />
            <tbody>
              {guests.map((g) => (
                <tr key={g.id}>
                  <Cell>
                    <Link
                      href={`/guests/${g.id}`}
                      className="inline-flex min-h-11 items-center gap-3 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      <Initials name={g.name} />
                      {g.name}
                    </Link>
                  </Cell>
                  <Cell className="whitespace-nowrap">{g.phone ? formatPhone(g.phone) : "-"}</Cell>
                  <Cell>{g.email ?? "-"}</Cell>
                  <Cell className="text-ink-soft">{g.note ?? "-"}</Cell>
                </tr>
              ))}
            </tbody>
          </HotelTable>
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
              >
                {g.phone ? <span>{formatPhone(g.phone)}</span> : null}
                {g.note ? <span>{g.note}</span> : null}
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            page={page}
            total={result.count ?? 0}
            hrefFor={(p) =>
              `/guests?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), page: String(p) }).toString()}`
            }
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
