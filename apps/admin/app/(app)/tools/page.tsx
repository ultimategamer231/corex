import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { Download, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction } from "@/components/confirm-action";
import { formatDay } from "@/lib/format";
import { getAdminSession } from "@/lib/session";
import {
  newsLabel,
  parsePeopleFilters,
  peopleQuery,
  toolLabel,
  type ToolPerson,
  TOOLS,
} from "@/lib/tools";
import { fetchPeople, newsCounts, peopleNumbers } from "@/lib/tools-data";
import { deletePerson } from "./actions";

export const metadata: Metadata = { title: "Corex Tools" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const tabs = [
  ["all", "All"],
  ["yes", "Said yes"],
  ["no", "Said no"],
] as const;

export default async function ToolsPage({ searchParams }: Props) {
  const filters = parsePeopleFilters(await searchParams);
  const page = filters.page ?? 1;
  const offset = (page - 1) * PAGE_SIZE;
  const { supabase } = await getAdminSession();
  const [{ rows, total }, counts, numbers] = await Promise.all([
    fetchPeople(supabase, filters, { offset, limit: PAGE_SIZE }),
    newsCounts(supabase, filters),
    peopleNumbers(supabase),
  ]);
  const searched = Boolean(filters.q || filters.tool);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Corex Tools"
        description="People with a free account. Send news only to people who said yes."
        actions={
          <a
            href={`/tools/export${peopleQuery(filters, { page: undefined })}`}
            className={buttonVariants({ variant: "secondary" })}
          >
            <Download aria-hidden="true" />
            Export CSV
          </a>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <Stat label="Accounts" value={numbers.all} />
        <Stat label="Want news" value={numbers.news} />
        <Stat label="New, last 7 days" value={numbers.week} />
        <Stat label="Used most first" value={toolLabel(numbers.firstTool)} />
      </div>

      <nav aria-label="Answer about news" className="overflow-x-auto">
        <ul className="flex gap-1 border-b border-border">
          {tabs.map(([key, label]) => {
            const active = (filters.news ?? "all") === key;
            const news = key === "all" ? undefined : key;
            return (
              <li key={key}>
                <Link
                  href={`/tools${peopleQuery(filters, { news, page: undefined })}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-3 font-semibold whitespace-nowrap",
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-soft hover:text-primary",
                  )}
                >
                  {label}
                  <span className="rounded-full bg-surface-muted px-2 text-xs font-bold text-ink-soft">
                    {counts[key]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <form
        method="get"
        aria-label="Search accounts"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[20rem_13rem_auto] lg:items-end lg:justify-start"
      >
        {filters.news ? <input type="hidden" name="news" value={filters.news} /> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="q">Search</Label>
          <Input
            id="q"
            name="q"
            type="search"
            placeholder="Name or email"
            defaultValue={filters.q ?? ""}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tool">First tool</Label>
          <Select id="tool" name="tool" defaultValue={filters.tool ?? ""}>
            <option value="">All tools</option>
            {TOOLS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:[&>button]:w-full">
          <button type="submit" className={buttonVariants()}>
            Search
          </button>
          {searched ? (
            <Link
              href={`/tools${peopleQuery({ news: filters.news })}`}
              className={buttonVariants({ variant: "ghost" })}
            >
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Wrench />}
          title={numbers.all === 0 ? "No accounts yet" : "Nobody matches"}
          description={
            numbers.all === 0
              ? "People who make a free account at Corex Tools appear here."
              : "Try another name, or choose All."
          }
        />
      ) : (
        <>
          <CardList label="Accounts">
            {rows.map((person) => (
              <li key={person.id}>
                <PersonCard person={person} />
              </li>
            ))}
          </CardList>
          <div className="hidden md:block">
            <TableScroll label="Accounts">
              <Table>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Email</Th>
                    <Th>Signed up</Th>
                    <Th>News from Corex</Th>
                    <Th>First tool</Th>
                    <Th>
                      <span className="sr-only">Delete</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((person) => (
                    <tr key={person.id}>
                      <Td className="font-semibold">{person.name}</Td>
                      <Td>{person.email}</Td>
                      <Td className="whitespace-nowrap">{formatDay(person.created_at)}</Td>
                      <Td>
                        <Badge variant={person.news ? "brand" : "neutral"}>
                          {newsLabel(person)}
                        </Badge>
                      </Td>
                      <Td className="whitespace-nowrap">{toolLabel(person.first_tool)}</Td>
                      <Td className="text-right">
                        <DeleteButton person={person} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-[70ch] text-[15px] text-muted">
              {offset + 1} to {offset + rows.length} of {total}. The CSV follows your filter. Each
              person who said yes has a personal link in it to stop the news with one tap.
            </p>
            <Pagination
              page={page}
              total={total}
              hrefFor={(p) => `/tools${peopleQuery(filters, { page: p })}`}
              className="sm:min-w-80"
            />
          </div>
        </>
      )}
    </div>
  );
}

function DeleteButton({ person }: { person: ToolPerson }) {
  return (
    <div className="shrink-0 [&_button]:text-danger">
      <ConfirmAction
        action={deletePerson}
        fields={{ personId: person.id }}
        triggerLabel="Delete"
        triggerName={`Delete the account of ${person.name}`}
        triggerVariant="ghost"
        title="Delete this account?"
        description={`${person.name} (${person.email}) is removed for good and signed out on every phone. Do this only when the person asked for it.`}
        confirmLabel="Delete account"
      />
    </div>
  );
}

function PersonCard({ person }: { person: ToolPerson }) {
  return (
    <div className="rounded-xl border border-border bg-background p-4 pb-2">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-semibold break-words">{person.name}</p>
        <Badge variant={person.news ? "brand" : "neutral"}>
          {person.news ? "Wants news" : "No news"}
        </Badge>
      </div>
      <p className="mt-1 text-[15px] break-all text-ink-soft">{person.email}</p>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          {formatDay(person.created_at)} · First: {toolLabel(person.first_tool)}
        </p>
        <DeleteButton person={person} />
      </div>
    </div>
  );
}
