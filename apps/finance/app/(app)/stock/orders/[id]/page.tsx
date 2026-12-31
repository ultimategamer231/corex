import { whatsappLink, whatsappNumber } from "@corex/core/phone";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { WriteLink } from "@/components/reads";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { dialCode } from "@/lib/countries";
import { demoInstance } from "@/lib/demo";
import { loadPaper } from "@/lib/documents";
import { loadOrder, orderDoc, orderName } from "@/lib/orders";
import { getSettings } from "@/lib/org";
import { amountOf, loadExpected, orderState, stillComes } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";
import { cancelStock, deleteOrder, finishOrder } from "../../actions";

const W = words.stock;
const O = W.orders;
export const metadata: Metadata = { title: O.number };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
};

/** One order the way the supplier gets it, with what came of it beside it. */
export default async function OrderPage({ params, searchParams }: Props) {
  const { supabase, office } = await requireStockPage();
  const [{ id }, { done }, show, business, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  const order = isUuid(id) ? await loadOrder(supabase, id) : null;
  if (!order) notFound();
  const doc = await orderDoc(supabase, order, business.country);
  const [paper, lines, deliveries] = await Promise.all([
    loadPaper(doc),
    order.status === "draft" ? [] : loadExpected(supabase, id),
    supabase
      .from("deliveries")
      .select("id, came_on, paper_no")
      .eq("order_id", id)
      .eq("status", "booked")
      .order("came_on")
      .order("id")
      .limit(50)
      .then(rows),
  ]);
  const name = orderName(order.number);
  const draft = order.status === "draft";
  const open = order.status === "sent";
  const sign = orderState(order, todayIso(settings.timezone));
  const pdf = `/stock/orders/${id}/pdf`;
  const phone = whatsappNumber(doc.paper.buyer.phone, dialCode(business.country));
  const message = O.whatsappText(
    name ?? "",
    order.lines
      .slice(0, 60)
      .map((l) => `${show.figure(l.quantity)} x ${l.description}`)
      .join("\n"),
    doc.paper.seller.name,
  );
  return (
    <>
      <PageHeader
        title={name ? O.title(name) : O.draft}
        back={{ href: "/stock/orders", label: W.tabs.orders }}
        sign={<State look={sign.look}>{sign.label}</State>}
        actions={
          <>
            {office && draft ? (
              <>
                <ConfirmAction
                  action={finishOrder}
                  fields={{ id }}
                  triggerLabel={O.finish}
                  triggerVariant="accent"
                  triggerSize="md"
                  variant="primary"
                  title={O.finishAsk}
                  description={O.finishAbout}
                  confirmLabel={O.finish}
                />
                <WriteLink
                  href={`/stock/orders/${id}/edit`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {O.edit}
                </WriteLink>
                <ConfirmAction
                  action={deleteOrder}
                  fields={{ id }}
                  triggerLabel={O.remove}
                  triggerSize="md"
                  title={O.removeAsk}
                  description={O.removeAbout}
                  confirmLabel={O.remove}
                />
              </>
            ) : null}
            {office && open ? (
              <WriteLink
                href={`/stock/deliveries/new?order=${id}`}
                className={buttonVariants({ variant: "accent" })}
              >
                {O.take}
              </WriteLink>
            ) : null}
            {draft ? null : (
              <a
                href={pdf}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary" })}
              >
                {O.openPdf}
              </a>
            )}
            {office && open ? (
              <ConfirmAction
                action={cancelStock}
                fields={{ id, what: "order" }}
                triggerLabel={O.end}
                triggerSize="md"
                title={O.endAsk}
                description={O.endAbout}
                confirmLabel={O.end}
                reasonLabel={O.why}
              />
            ) : null}
          </>
        }
      />
      {done === "saved" || done === "sent" ? (
        <Alert tone="success" className="mb-5">
          {O[done]}
        </Alert>
      ) : null}
      {order.status === "done" && order.end_reason ? (
        <Alert tone="info" className="mb-5">
          {`${O.ended}: ${order.end_reason}`}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <PaperSheet paper={paper} />
        {draft ? null : (
          <div className="flex flex-col gap-4">
            {open && office ? (
              <SideCard>
                {demoInstance() ? (
                  <p className="text-sm text-muted">{O.whatsappDemo}</p>
                ) : (
                  <a
                    href={
                      phone
                        ? whatsappLink(phone, message)
                        : `https://wa.me/?text=${encodeURIComponent(message)}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: "primary", className: "w-full" })}
                  >
                    <MessageCircle aria-hidden="true" />
                    {O.whatsapp}
                  </a>
                )}
              </SideCard>
            ) : null}
            <SideCard title={O.cameColumn}>
              <ul className="-my-2 max-h-96 divide-y divide-border overflow-y-auto">
                {lines.map((l) => (
                  <li key={l.line_id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 break-words">{l.description}</span>
                    <span
                      className={
                        stillComes(l) > 0
                          ? "whitespace-nowrap tabular-nums"
                          : "whitespace-nowrap text-muted tabular-nums"
                      }
                    >
                      {O.came(show.figure(l.came), amountOf(show, l.ordered, l.unit))}
                    </span>
                  </li>
                ))}
              </ul>
            </SideCard>
            {deliveries.length > 0 ? (
              <SideCard title={O.deliveries}>
                <ul>
                  {deliveries.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/stock/deliveries/${d.id}`}
                        className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
                      >
                        {[show.day(d.came_on), d.paper_no].filter(Boolean).join(", ")}
                      </Link>
                    </li>
                  ))}
                </ul>
              </SideCard>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
}
