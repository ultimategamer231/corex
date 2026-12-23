import { rows } from "@corex/product/queries";
import { cleanSearch } from "@corex/product/search";
import { Button } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { ChevronRight, Search, Users } from "lucide-react";
import Link from "next/link";
import { getSession } from "@/lib/session";

/** The treasurer finds a member by name or number, and sees nothing else about them. */
export async function MemberNames({ search }: { search: unknown }) {
  const { supabase } = await getSession();
  const text = typeof search === "string" ? search.trim() : "";
  const term = cleanSearch(text);
  const found =
    term.length >= 2 ? rows(await supabase.rpc("member_names", { p_text: term })) : null;
  return (
    <>
      <PageHeader title="Members" description="Find a member to see what they gave." />
      <form className="mb-5 flex items-end gap-3" role="search" aria-label="Find a member">
        <div className="flex max-w-md min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="q">Name or number</Label>
          <Input id="q" name="q" type="search" defaultValue={text} minLength={2} />
        </div>
        <Button type="submit" variant="secondary">
          <Search aria-hidden="true" />
          Find
        </Button>
      </form>
      {found === null || found.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={found ? "Nobody found" : "Who are you looking for?"}
          description={
            found ? "Try another name or number." : "Type at least two letters of the name."
          }
        />
      ) : (
        <Card className="max-w-2xl px-5 py-2">
          <ul className="flex flex-col divide-y divide-border-subtle">
            {found.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/giving/members/${m.id}`}
                  className="flex min-h-14 items-center gap-3 py-2"
                >
                  <Initials name={`${m.first_name} ${m.last_name}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words text-primary">
                      {m.first_name} {m.last_name}
                    </span>
                    <span className="block text-sm text-muted">{m.number}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          {found.length === 20 ? (
            <p className="py-3 text-sm text-muted">The first 20. Type more to find others.</p>
          ) : null}
        </Card>
      )}
    </>
  );
}
