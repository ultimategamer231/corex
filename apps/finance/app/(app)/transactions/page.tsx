import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { lastTwelveMonths, periodFrom } from "@corex/product/period";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Paperclip } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { LargeNote } from "@/components/money/large";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PendingEntries } from "@/components/pending";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loadCategories } from "@/lib/finance";
import { loadPlaces } from "@/lib/money-forms";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.money;
export const metadata: Metadata = { title: W.title };

/** What can be shown, by the words that old links and bookmarks use. */
const SHOW = {
  income: { label: W.kinds.in, column: "kind", value: "in" },
  expense: { label: W.kinds.out, column: "kind", value: "out" },
  transfer: { label: W.kinds.transfer, column: "kind", value: "transfer" },
  invoices: { label: W.invoicePayments, column: "for_kind", value: "sales_payment" },
  bills: { label: W.billPayments, column: "for_kind", value: "supplier_payment" },
} as const;

type Props = {
  searchParams: Promise<
    Partial<
      Record<"type" | "account" | "contact" | "category" | "from" | "to" | "page" | "at", string>
    >
  >;
};

export default async function MoneyPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles([...RECORDERS, "auditor"]);
  const manager = memberHas(member, MANAGER);
  const [settings, params, show] = await Promise.all([getSettings(), searchParams, getShow()]);
  const period = periodFrom(params, lastTwelveMonths(todayIso(settings.timezone)));
  const type = (Object.keys(SHOW) as (keyof typeof SHOW)[]).find((t) => t === params.type);
  const account = isUuid(params.account) ? params.account : undefined;
  const contact = isUuid(params.contact) ? params.contact : undefined;
  const category = isUuid(params.category) ? params.category : undefined;
  const at = openedAt(params.at);
  const [{ list: entries, total, page }, places, categories, contactName] = await Promise.all([
    readPage(pageFrom(params.page), (first, last) => {
      let query = supabase
        .from("money_entries")
        .select(
          `id, kind, for_kind, entry_date, amount_minor, currency, memo, status, account:accounts!money_entries_account_id_fkey(name), to_account:accounts!money_entries_to_account_id_fkey(name), money_entry_parts(line_no, chart_accounts(name)), wanted:money_entry_parts${category ? "!inner" : ""}(account_id), counterparties(name), money_files(file_id)`,
          { count: "exact" },
        )
        .gte("entry_date", period.from)
        .lte("entry_date", period.to)
        .lte("created_at", at);
      if (type) query = query.eq(SHOW[type].column, SHOW[type].value);
      if (account) query = query.or(`account_id.eq.${account},to_account_id.eq.${account}`);
      if (contact) query = query.eq("contact_id", contact);
      if (category) query = query.eq("wanted.account_id", category);
      return query
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(first, last);
    }),
    loadPlaces(supabase, true),
    loadCategories(supabase),
    contact
      ? supabase
          .from("counterparties")
          .select("name")
          .eq("id", contact)
          .maybeSingle()
          .then((r) => rows(r)?.name)
      : undefined,
  ]);
  const hrefFor = pageHref(
    "/transactions",
    { type, account, contact, category, ...period },
    { at },
  );

  return (
    <>
      <PageHeader
        title={W.title}
        description={manager ? W.about : W.aboutOwn}
        actions={
          <>
            <WriteLink
              className={buttonVariants({ variant: "accent" })}
              href="/transactions/new?type=income"
            >
              {W.add.in}
            </WriteLink>
            <WriteLink
              className={buttonVariants({ variant: "secondary" })}
              href="/transactions/new?type=expense"
            >
              {W.add.out}
            </WriteLink>
            {manager ? (
              <>
                <WriteLink
                  className={buttonVariants({ variant: "secondary" })}
                  href="/transactions/new?type=transfer"
                >
                  {W.add.transfer}
                </WriteLink>
                <WriteLink
                  className={buttonVariants({ variant: "secondary" })}
                  href="/transactions/new?type=give"
                >
                  {W.add.give}
                </WriteLink>
              </>
            ) : null}
          </>
        }
      />
      <div className="mb-5 flex flex-col gap-3 empty:hidden">
        <LargeNote />
        <PendingEntries />
      </div>
      {contactName ? (
        <p className="mb-4 flex flex-wrap items-center gap-x-4 rounded-lg border border-border bg-surface px-4 py-1.5">
          {W.onlyWith(contactName)}
          <Link
            href={pageHref("/transactions", { type, account, category, ...period })(1)}
            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          >
            {W.withEverybody}
          </Link>
        </p>
      ) : null}
      <Filters label={W.filter}>
        {contact ? <input type="hidden" name="contact" value={contact} /> : null}
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="type">{W.show}</Label>
          <Select id="type" name="type" defaultValue={type ?? ""}>
            <option value="">{W.everything}</option>
            {Object.entries(SHOW).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-52 flex-col gap-1.5">
          <Label htmlFor="account">{W.account}</Label>
          <Select id="account" name="account" defaultValue={account ?? ""}>
            <option value="">{W.allAccounts}</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.staff ? W.withPerson(p.name, p.currency) : p.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-56 flex-col gap-1.5">
          <Label htmlFor="category">{W.category}</Label>
          <Select id="category" name="category" defaultValue={category ?? ""}>
            <option value="">{W.allCategories}</option>
            {(["income", "cost"] as const).map((side) => (
              <optgroup key={side} label={side === "income" ? W.kinds.in : W.kinds.out}>
                {categories
                  .filter((c) => c.type === side && (c.active || c.id === category))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </div>
        <div className="flex w-40 flex-col gap-1.5">
          <Label htmlFor="from">{W.from}</Label>
          <Input id="from" name="from" type="date" defaultValue={period.from} />
        </div>
        <div className="flex w-40 flex-col gap-1.5">
          <Label htmlFor="to">{W.to}</Label>
          <Input id="to" name="to" type="date" defaultValue={period.to} />
        </div>
      </Filters>

      {entries.length === 0 ? (
        <Card className="p-6">
          <h2 className="font-display text-[19px] font-bold">{W.none}</h2>
          <p className="mt-1 text-muted">{W.noneAbout}</p>
        </Card>
      ) : (
        <TableScroll
          label={W.title}
          foot={<Pages label={W.title} page={page} total={total} hrefFor={hrefFor} />}
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.day}</Th>
                <Th>{W.what}</Th>
                <Th className="@max-2xl:hidden">{W.account}</Th>
                <Th numeric className="@max-xl:hidden">
                  {W.columnIn}
                </Th>
                <Th numeric className="@max-xl:hidden">
                  {W.columnOut}
                </Th>
                <Th numeric className="@xl:hidden">
                  {W.amount}
                </Th>
              </tr>
            </thead>
            <tbody>
              {entries.map((t) => {
                const kind = t.kind as keyof typeof W.kinds;
                const moved = kind === "transfer";
                const what =
                  t.for_kind === "sales_payment"
                    ? W.invoicePaid
                    : t.for_kind === "supplier_payment"
                      ? W.billPaid
                      : t.for_kind === "tax"
                        ? W.taxOffice
                        : t.money_entry_parts
                            .sort((a, b) => a.line_no - b.line_no)
                            .map((p) => p.chart_accounts?.name)
                            .filter(Boolean)
                            .join(", ");
                const place = moved
                  ? W.movedTo(t.account?.name ?? "", t.to_account?.name ?? "")
                  : t.account?.name;
                const amount = (
                  <span className={cn(t.status === "void" && "text-muted line-through")}>
                    {show.money(t.amount_minor, t.currency)}
                  </span>
                );
                return (
                  <tr key={t.id}>
                    <Td className="pt-4 align-top whitespace-nowrap">
                      <span className="@max-xl:hidden">{show.day(t.entry_date)}</span>
                      <span className="@xl:hidden">{show.shortDay(t.entry_date)}</span>
                    </Td>
                    <Td className="py-1 align-top">
                      <Link
                        className="inline-flex min-h-11 min-w-11 items-center gap-2 py-2 leading-snug font-medium text-primary underline-offset-[3px] hover:underline"
                        href={`/transactions/${t.id}`}
                      >
                        {t.counterparties?.name ?? (what || W.kinds[kind])}
                        {t.money_files.length > 0 ? (
                          <Paperclip
                            className="size-4 shrink-0 text-muted"
                            role="img"
                            aria-label={W.photo}
                          />
                        ) : null}
                      </Link>
                      {t.status === "void" ? (
                        <State look="wrong" className="ml-2">
                          {W.cancelled}
                        </State>
                      ) : null}
                      <span className="-mt-1.5 block pb-1.5 text-sm text-muted">
                        {[moved ? place : t.counterparties ? what : "", t.memo]
                          .filter(Boolean)
                          .join(". ")}
                      </span>
                    </Td>
                    <Td className="pt-4 align-top @max-2xl:hidden">{moved ? "" : place}</Td>
                    <Td numeric className="pt-4 align-top whitespace-nowrap @max-xl:hidden">
                      {kind === "in" ? amount : null}
                    </Td>
                    <Td numeric className="pt-4 align-top whitespace-nowrap @max-xl:hidden">
                      {kind === "out" ? amount : null}
                      {moved ? <span className="text-muted">{amount}</span> : null}
                    </Td>
                    <Td numeric className="pt-4 align-top whitespace-nowrap @xl:hidden">
                      {amount}
                      <span className="block text-sm text-muted">{W.kinds[kind]}</span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
