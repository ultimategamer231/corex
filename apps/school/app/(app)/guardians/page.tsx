import { Badge } from "@corex/ui/components/badge";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Contact, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GuardianEdit } from "@/components/guardian-edit";
import { requireEdition } from "@/lib/edition";
import { type Child, childrenOf, searchWords } from "@/lib/people";
import { GRADES_OFFICE, REGISTRAR } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Guardians" };

type Props = { searchParams: Promise<{ q?: string; page?: string }> };

function Children({ list }: { list: Child[] }) {
  if (list.length === 0) return <span className="text-muted">None</span>;
  return (
    <span className="flex flex-wrap gap-x-4">
      {list.map((c) => (
        <Link
          key={c.id}
          href={`/students/${c.id}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-primary hover:underline"
        >
          <span className="font-semibold">{c.name}</span>
          <span className="text-muted">{c.class ?? ""}</span>
        </Link>
      ))}
    </span>
  );
}

/** Every parent and guardian, with their children and their phone. */
export default async function GuardiansPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(GRADES_OFFICE);
  requireEdition("highschool");
  const params = await searchParams;
  const page = pageFrom(params.page);
  const words = searchWords(params.q);
  let query = supabase
    .from("guardian_directory")
    .select(
      "id, first_name, last_name, relationship, phone, whatsapp, email, has_sign_in, children",
      { count: "exact" },
    );
  for (const w of words) query = query.like("search_text", `%${w}%`);
  const { data, count, error } = await query
    .order("last_name")
    .order("first_name")
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  const total = count ?? 0;
  const edits = memberHas(member, REGISTRAR);
  const guardians = data.map((g) => ({
    id: g.id ?? "",
    first_name: g.first_name ?? "",
    last_name: g.last_name ?? "",
    relationship: g.relationship,
    phone: g.phone,
    whatsapp: g.whatsapp,
    email: g.email,
    signIn: g.has_sign_in === true,
    children: childrenOf(g.children),
  }));
  return (
    <>
      <PageHeader
        title="Guardians"
        description={`${total.toLocaleString("en-US")} ${total === 1 ? "guardian" : "guardians"}${words.length > 0 ? " found" : ""}`}
      />
      <form
        className="mb-5 flex flex-wrap items-end gap-3"
        role="search"
        aria-label="Find guardians"
      >
        <div className="flex min-w-60 flex-1 flex-col gap-1.5">
          <Label htmlFor="q">Name, phone or child&apos;s name</Label>
          <Input id="q" name="q" type="search" defaultValue={params.q ?? ""} />
        </div>
        <Button type="submit" variant="secondary">
          <Search aria-hidden="true" />
          Search
        </Button>
      </form>
      {guardians.length === 0 ? (
        <EmptyState
          icon={<Contact />}
          title={words.length > 0 ? "Nobody matches" : "No guardians yet"}
          description={
            words.length > 0
              ? "Try part of a name, or the last digits of the phone."
              : "Guardians are added when a student is admitted."
          }
          action={
            words.length > 0 ? (
              <Link href="/guardians" className={buttonVariants({ variant: "secondary" })}>
                Show all guardians
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <CardList label="Guardians">
            {guardians.map((g) => (
              <CardListItem
                key={g.id}
                title={
                  <span className="inline-flex min-h-11 items-center font-semibold">
                    {g.first_name} {g.last_name}
                  </span>
                }
                badge={edits ? <GuardianEdit guardian={g} /> : undefined}
              >
                <span>{[g.relationship, g.phone].filter(Boolean).join(", ")}</span>
                <span className="basis-full">
                  <Children list={g.children} />
                </span>
              </CardListItem>
            ))}
          </CardList>
          <TableScroll label="Guardians" className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  <Th>Guardian</Th>
                  <Th>Phone</Th>
                  <Th>Children</Th>
                  <Th>Parent sign-in</Th>
                  {edits ? (
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {guardians.map((g) => (
                  <tr key={g.id}>
                    <Td>
                      <span className="flex items-center gap-3">
                        <Initials name={`${g.first_name} ${g.last_name}`} />
                        <span className="flex flex-col">
                          <span className="font-semibold whitespace-nowrap">
                            {g.first_name} {g.last_name}
                          </span>
                          <span className="text-[13px] text-muted">{g.relationship}</span>
                        </span>
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {g.phone ?? "-"}
                      {g.whatsapp && g.whatsapp !== g.phone ? (
                        <span className="block text-[13px] text-muted">WhatsApp {g.whatsapp}</span>
                      ) : null}
                    </Td>
                    <Td>
                      <Children list={g.children} />
                    </Td>
                    <Td>
                      {g.signIn ? (
                        <Badge variant="brand">Active</Badge>
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </Td>
                    {edits ? (
                      <Td className="text-right">
                        <GuardianEdit guardian={g} />
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
          <Pagination
            page={page}
            total={total}
            hrefFor={(p) =>
              `/guardians?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), page: String(p) }).toString()}`
            }
          />
        </div>
      )}
    </>
  );
}
