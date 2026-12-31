import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { WriteLink } from "@/components/reads";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { mayBuy } from "@/lib/buying";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { amountOf, loadDelivery } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";
import { cancelStock } from "../../actions";

const W = words.stock;
const D = W.deliveries;
export const metadata: Metadata = { title: D.add };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};

/** What came on one day, and whether its bill is here. */
export default async function DeliveryPage({ params, searchParams }: Props) {
  const { supabase, costs, office } = await requireStockPage();
  const [{ id }, query, show, business, buys] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    mayBuy(),
  ]);
  const delivery = isUuid(id) ? await loadDelivery(supabase, id) : null;
  if (!delivery) notFound();
  const worth = costs
    ? await supabase.from("deliveries").select("base_minor").eq("id", id).maybeSingle().then(rows)
    : null;
  const page = pageFrom(query.page);
  const cancelled = delivery.status === "void";
  const unbilled = Number(delivery.unbilled);
  const bills = [...new Set(delivery.lines.flatMap((l) => l.bill ?? []))];
  return (
    <>
      <PageHeader
        title={D.title(show.day(delivery.came_on))}
        back={{ href: "/stock/deliveries", label: W.tabs.deliveries }}
        sign={
          cancelled ? (
            <State look="wrong">{D.state.void}</State>
          ) : unbilled > 0 ? (
            <State look="waits">{D.billWaits}</State>
          ) : (
            <State look="done">{D.billHere}</State>
          )
        }
        description={[
          delivery.supplier,
          delivery.paper_no,
          delivery.made_by && `${D.by} ${delivery.made_by}`,
          delivery.note,
        ]
          .filter(Boolean)
          .join(". ")}
        actions={
          cancelled ? null : (
            <>
              {unbilled > 0 && buys ? (
                <WriteLink
                  href={`/bills/new?delivery=${id}`}
                  className={buttonVariants({ variant: "accent" })}
                >
                  {D.writeBill}
                </WriteLink>
              ) : null}
              {office && bills.length === 0 ? (
                <ConfirmAction
                  action={cancelStock}
                  fields={{ id, what: "delivery" }}
                  triggerLabel={D.cancel}
                  triggerSize="md"
                  title={D.cancelAsk}
                  description={D.cancelAbout}
                  confirmLabel={D.cancel}
                  reasonLabel={words.buying.reason}
                />
              ) : null}
            </>
          )
        }
      />
      {query.done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {D.saved}
        </Alert>
      ) : null}
      {cancelled ? (
        <Alert tone="info" className="mb-5">
          {`${D.state.void}: ${delivery.void_reason ?? ""}`}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <TableScroll
          label={D.came}
          foot={
            <Pages
              label={D.came}
              page={page}
              total={delivery.lines.length}
              hrefFor={pageHref(`/stock/deliveries/${id}`, {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{D.item}</Th>
                <Th numeric>{D.now}</Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(delivery.lines, page).map((l) => (
                <tr key={l.id}>
                  <Td className="font-medium">{l.description}</Td>
                  <Td numeric>{amountOf(show, l.quantity, l.unit)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        <div className="flex flex-col gap-4 empty:hidden">
          {costs && delivery.order_id ? (
            <SideCard title={D.order}>
              <Link
                href={`/stock/orders/${delivery.order_id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
              >
                {delivery.order_number}
              </Link>
            </SideCard>
          ) : null}
          {costs && bills.length > 0 ? (
            <SideCard title={D.bill}>
              <ul>
                {bills.map((bill) => (
                  <li key={bill}>
                    <Link
                      href={`/bills/${bill}`}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
                    >
                      {D.seeBill}
                    </Link>
                  </li>
                ))}
              </ul>
            </SideCard>
          ) : null}
          {worth && unbilled > 0 && !cancelled ? (
            <SideCard title={D.value}>
              <p className="font-display text-[22px] font-bold tabular-nums">
                {show.money(worth.base_minor, business.main_currency)}
              </p>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
