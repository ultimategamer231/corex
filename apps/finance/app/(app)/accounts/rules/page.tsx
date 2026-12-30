import type { Metadata } from "next";
import { removeRule } from "@/app/(app)/accounts/bank-actions";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.rules };

/** The client's own rules for the lines of the bank. They are made while entering a line. */
export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  // The books: without them the page opens the first questions.
  const [{ supabase }] = await Promise.all([requireRoles(MANAGER), getBusiness()]);
  const { list, total, page } = await readPage(pageFrom((await searchParams).page), (from, to) =>
    supabase
      .from("bank_rules")
      .select(
        "id, contains, direction, category:chart_accounts(name), contact:counterparties(name)",
        {
          count: "exact",
        },
      )
      .order("contains")
      .order("id")
      .range(from, to),
  );
  return (
    <>
      <PageHeader
        title={W.rules}
        description={W.rulesAbout}
        back={{ href: "/accounts", label: words.accounts.title }}
      />
      {total === 0 ? (
        <Card className="p-6">
          <p>{W.rulesNone}</p>
        </Card>
      ) : (
        <TableScroll
          label={W.rules}
          foot={
            <Pages
              label={W.rules}
              page={page}
              total={total}
              hrefFor={pageHref("/accounts/rules", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.ruleWords}</Th>
                <Th className="@max-2xl:hidden">{W.what}</Th>
                <Th>{W.category}</Th>
                <Th className="@max-2xl:hidden">{W.person}</Th>
                <Th>
                  <span className="sr-only">{W.removeFile}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium break-words">{r.contains}</Td>
                  <Td className="@max-2xl:hidden">{W.directions[r.direction as "in" | "out"]}</Td>
                  <Td>{r.category.name}</Td>
                  <Td className="@max-2xl:hidden">{r.contact?.name}</Td>
                  <Td className="text-right">
                    <ConfirmAction
                      action={removeRule}
                      fields={{ id: r.id }}
                      triggerLabel={
                        <>
                          {W.removeFile}
                          <span className="sr-only">{` ${r.contains}`}</span>
                        </>
                      }
                      title={W.removeRuleAsk(r.contains)}
                      description={W.removeRuleAbout}
                      confirmLabel={W.removeFile}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
