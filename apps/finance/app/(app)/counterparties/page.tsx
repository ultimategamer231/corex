import { WriteLink } from "@/components/reads";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { Card } from "@/components/card";
import { ContactFilters, ContactTable, kindFrom } from "@/components/contacts-view";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { getShow } from "@/lib/business";
import { type ContactKind, openFor } from "@/lib/contacts";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.contacts;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<Partial<Record<"name" | "kind" | "page", string>>> };

export default async function ContactsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles([...RECORDERS, "auditor"]);
  const office = memberHas(member, MANAGER);
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const name = (params.name ?? "").trim().slice(0, 80);
  const kind = kindFrom(params.kind);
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
          <WriteLink href="/counterparties/new" className={buttonVariants({ variant: "accent" })}>
            {W.add}
          </WriteLink>
        }
      />
      <ContactFilters name={name} kind={kind} hidden />
      {list.length === 0 ? (
        <Card className="p-6">
          <h2 className="font-display text-[19px] font-bold">{chosen ? W.noneHere : W.none}</h2>
          {chosen ? null : <p className="mt-1 text-muted">{W.noneAbout}</p>}
        </Card>
      ) : (
        <ContactTable
          list={list.map((c) => ({ ...c, type: c.type as ContactKind }))}
          sides={sides}
          show={show}
          foot={
            <Pages
              label={W.title}
              page={page}
              total={total}
              hrefFor={pageHref("/counterparties", { name, kind })}
            />
          }
        />
      )}
    </>
  );
}
