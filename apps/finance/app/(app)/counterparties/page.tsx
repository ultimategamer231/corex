import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { type ContactKind, openFor } from "@/lib/contacts";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.contacts;
export const metadata: Metadata = { title: W.title };

const SHOW = { customer: W.kinds.customer, vendor: W.kinds.vendor, hidden: W.notUsed };
type Props = { searchParams: Promise<Partial<Record<"name" | "kind" | "page", string>>> };

export default async function ContactsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const office = memberHas(member, MANAGER);
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const name = (params.name ?? "").trim().slice(0, 80);
  const kind = (Object.keys(SHOW) as (keyof typeof SHOW)[]).find((k) => k === params.kind);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) => {
    let query = supabase
      .from("counterparties")
      .select("id, name, type, phone, email, active", { count: "exact" })
      .eq("active", kind !== "hidden");
    // What a person types is a text here, never a pattern.
    if (name) query = query.ilike("name", `%${name.replace(/[\\%_]/g, "\\$&")}%`);
    if (kind === "customer" || kind === "vendor") query = query.in("type", [kind, "both"]);
    return query.order("name").order("id").range(from, to);
  });
  const ids = list.map((c) => c.id);
  const sides = office
    ? await Promise.all([openFor(supabase, ids), openFor(supabase, ids, "supplier")])
    : [];
  const chosen = Boolean(name || kind);
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          <Link href="/counterparties/new" className={buttonVariants({ variant: "accent" })}>
            {W.add}
          </Link>
        }
      />
      <Filters label={W.filter}>
        <div className="flex w-60 max-w-full flex-col gap-1.5">
          <Label htmlFor="name">{W.search}</Label>
          <Input id="name" name="name" type="search" defaultValue={name} maxLength={80} />
        </div>
        <div className="flex w-48 flex-col gap-1.5">
          <Label htmlFor="kind">{W.kind}</Label>
          <Select id="kind" name="kind" defaultValue={kind ?? ""}>
            <option value="">{W.everybody}</option>
            {Object.entries(SHOW).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </Filters>
      {list.length === 0 ? (
        <Card className="p-6">
          <h2 className="font-display text-[19px] font-bold">{chosen ? W.noneHere : W.none}</h2>
          {chosen ? null : <p className="mt-1 text-muted">{W.noneAbout}</p>}
        </Card>
      ) : (
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={page}
              total={total}
              hrefFor={pageHref("/counterparties", { name, kind })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.name}</Th>
                <Th className="@max-2xl:hidden">{W.kind}</Th>
                <Th className="@max-xl:hidden">{W.contact}</Th>
                {office ? <Th numeric>{W.owesYou}</Th> : null}
                {office ? <Th numeric>{W.youOwe}</Th> : null}
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <Td className="py-1">
                    <Link
                      href={`/counterparties/${c.id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.active ? null : (
                      <State look="quiet" className="ml-2">
                        {W.hidden}
                      </State>
                    )}
                  </Td>
                  <Td className="@max-2xl:hidden">{W.kinds[c.type as ContactKind]}</Td>
                  <Td className="text-ink-soft @max-xl:hidden">
                    {[c.phone, c.email].filter(Boolean).join(", ")}
                  </Td>
                  {sides.map((open, i) => (
                    <Td key={i} numeric>
                      {[...(open.get(c.id) ?? [])].map(([currency, { minor }]) => (
                        <span key={currency} className="block">
                          {show.money(minor, currency)}
                        </span>
                      ))}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
