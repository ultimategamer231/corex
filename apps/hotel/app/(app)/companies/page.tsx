import { money } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Building2, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CompanyFields } from "@/components/company-fields";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { must } from "@/lib/action";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { saveCompany } from "./actions";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  const { supabase, member } = await requireRoles(DESK);
  await requireFeature("companies");
  must(await supabase.rpc("catch_up"));
  const [{ baseCurrency }, companies] = await Promise.all([
    getSettings(),
    selectAll((from, to) =>
      supabase
        .from("company_list")
        .select("id, name, contact, here, owed_minor, running_minor, ready, late")
        .eq("active", true)
        .order("name")
        .order("id")
        .range(from, to),
    ),
  ]);
  const office = memberHas(member, OFFICE);
  type Row = (typeof companies)[number];
  const state = (c: Row) =>
    c.late ? (
      <Badge variant="danger">Late</Badge>
    ) : c.ready && office ? (
      <Badge variant="warning">{c.ready > 1 ? `${c.ready} to send` : "Invoice to send"}</Badge>
    ) : null;
  const here = (c: Row) => (c.here === 1 ? "1 guest here" : `${c.here ?? 0} guests here`);
  const sum = (key: "owed_minor" | "running_minor") =>
    companies.reduce((t, c) => t + (c[key] ?? 0), 0);
  return (
    <>
      <PageHeader
        title="Companies"
        description="They pay for their people, with one invoice for each month"
        actions={
          office ? (
            <FormDialog
              variant="accent"
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  New company
                </>
              }
              title="New company"
              description="On the next page you choose who may stay and what the company pays."
              action={saveCompany}
              submit="Open the account"
            >
              <CompanyFields />
            </FormDialog>
          ) : undefined
        }
      />
      {companies.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title="No companies yet"
          description={
            office
              ? "Open an account for a company or an NGO whose people stay here often."
              : "The Manager opens an account for a company whose people stay here often."
          }
        />
      ) : (
        <>
          <HotelTable label="Companies" className="hidden md:block">
            <Head
              columns={[
                "Company",
                { label: "Here now", right: true },
                { label: "Not invoiced yet", right: true },
                { label: "Not paid yet", right: true },
                { label: "State", hidden: true },
              ]}
            />
            <tbody>
              {companies.map((c) => (
                <tr key={c.id}>
                  <Cell>
                    <Link
                      href={`/companies/${c.id}`}
                      className="inline-flex min-h-11 min-w-32 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.contact ? <p className="-mt-2 text-sm text-muted">{c.contact}</p> : null}
                  </Cell>
                  <Cell right>{c.here}</Cell>
                  <Cell right>{money(c.running_minor, baseCurrency)}</Cell>
                  <Cell right className="font-semibold">
                    {money(c.owed_minor, baseCurrency)}
                  </Cell>
                  <Cell>{state(c)}</Cell>
                </tr>
              ))}
            </tbody>
            <Total
              cells={[
                "Together",
                companies.reduce((t, c) => t + (c.here ?? 0), 0),
                money(sum("running_minor"), baseCurrency),
                money(sum("owed_minor"), baseCurrency),
                "",
              ]}
            />
          </HotelTable>
          <CardList label="Companies">
            {companies.map((c) => (
              <CardListItem
                key={c.id}
                title={
                  <Link
                    href={`/companies/${c.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {c.name}
                  </Link>
                }
                badge={state(c)}
              >
                <span>{here(c)}</span>
                <span>Not invoiced yet {money(c.running_minor, baseCurrency)}</span>
                <span className="font-semibold">
                  Not paid yet {money(c.owed_minor, baseCurrency)}
                </span>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </>
  );
}
