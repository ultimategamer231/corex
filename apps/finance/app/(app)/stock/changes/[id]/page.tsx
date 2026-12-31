import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { lineLabel, namesOf } from "@/lib/labels";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { amountOf } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import type { ChangeKind } from "@/lib/stock-schema";
import { words } from "@/words";
import { cancelStock } from "../../actions";

const W = words.stock;
const C = W.changes;
export const metadata: Metadata = { title: W.tabs.changes };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};

export default async function ChangePage({ params, searchParams }: Props) {
  const { supabase, costs, office } = await requireStockPage();
  const [{ id }, query, show, business] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
  ]);
  if (!isUuid(id)) notFound();
  const [change, lines] = await Promise.all([
    supabase
      .from("stock_changes")
      .select(
        "id, kind, changed_on, note, status, void_reason, created_name, project_id, branch_id, chart_accounts(name)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    selectAll((from, to) =>
      supabase.rpc("moves_of", { p_source_id: id }).order("name").order("move_id").range(from, to),
    ),
  ]);
  if (!change) notFound();
  const place = lineLabel(await namesOf(supabase, [change]), change);
  const page = pageFrom(query.page);
  const main = business.main_currency;
  const worth = lines.reduce((sum, l) => sum + Math.abs(Number(l.value ?? 0)), 0);
  const cancelled = change.status === "void";
  return (
    <>
      <PageHeader
        title={C.kinds[change.kind as ChangeKind]}
        back={{ href: "/stock/changes", label: W.tabs.changes }}
        sign={cancelled ? <State look="wrong">{C.state.void}</State> : null}
        description={[
          show.day(change.changed_on),
          change.created_name && `${C.by} ${change.created_name}`,
          costs ? change.chart_accounts?.name : null,
          place,
          change.note,
        ]
          .filter(Boolean)
          .join(". ")}
        actions={
          office && !cancelled ? (
            <ConfirmAction
              action={cancelStock}
              fields={{ id, what: "change" }}
              triggerLabel={C.cancel}
              triggerSize="md"
              title={C.cancelAsk}
              description={C.cancelAbout}
              confirmLabel={C.cancel}
              reasonLabel={words.buying.reason}
            />
          ) : null
        }
      />
      {query.done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {C.saved}
        </Alert>
      ) : null}
      {cancelled ? (
        <Alert tone="info" className="mb-5">
          {`${C.state.void}: ${change.void_reason ?? ""}`}
        </Alert>
      ) : null}
      <TableScroll
        label={C.goods}
        foot={
          <Pages
            label={C.goods}
            page={page}
            total={lines.length}
            hrefFor={pageHref(`/stock/changes/${id}`, {})}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>{C.item}</Th>
              <Th numeric>{C.quantity}</Th>
              {costs ? <Th numeric>{C.value}</Th> : null}
            </tr>
          </thead>
          <tbody>
            {pageOf(lines, page).map((l) => (
              <tr key={l.move_id}>
                <Td className="py-1">
                  <Link
                    href={`/stock/items/${l.item_id}`}
                    className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                  >
                    {l.name}
                  </Link>
                </Td>
                <Td numeric>{amountOf(show, Math.abs(Number(l.quantity)), l.unit)}</Td>
                {costs ? <Td numeric>{show.amount(Math.abs(Number(l.value)), main)}</Td> : null}
              </tr>
            ))}
          </tbody>
          {costs ? (
            <tfoot>
              <tr>
                <Td>{W.total}</Td>
                <Td />
                <Td numeric>{show.money(worth, main)}</Td>
              </tr>
            </tfoot>
          ) : null}
        </Table>
      </TableScroll>
    </>
  );
}
