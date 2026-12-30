import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { SendDialog } from "@/components/selling/send-dialog";
import { Again, MessageState } from "@/components/selling/side";
import { SellingTabs } from "@/components/selling/tabs";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loadDocument } from "@/lib/documents";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { loadDueReminders, loadReminderRules } from "@/lib/reminders";
import { OWNER } from "@/lib/roles";
import { requireSelling } from "@/lib/selling";
import { sendingFor } from "@/lib/send";
import { memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.selling;
const R = W.reminders;
export const metadata: Metadata = { title: R.title };
type Props = { searchParams: Promise<{ page?: string; sent?: string; at?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** Whom to remind now, and what was sent. */
export default async function RemindersPage({ searchParams }: Props) {
  const { supabase, member } = await requireSelling();
  const [params, settings, show, due, { mode }] = await Promise.all([
    searchParams,
    getSettings(),
    getShow(),
    loadDueReminders(supabase),
    loadReminderRules(supabase),
  ]);
  const today = todayIso(settings.timezone);
  const at = openedAt(params.at);
  const page = pageFrom(params.page);
  const [now, sent] = await Promise.all([
    Promise.all(
      pageOf(due, page).map(async (d) => {
        const doc = await loadDocument(supabase, "invoice", d.invoice_id);
        return (
          doc && {
            doc,
            sending: await sendingFor(supabase, doc, {
              subject: d.subject,
              words: d.words,
              step: d.step_id,
            }),
          }
        );
      }),
    ),
    readPage(pageFrom(params.sent), (from, to) =>
      supabase
        .from("messages")
        .select(
          "id, document_kind, document_id, reminder, channel, to_address, state, problem, created_at, counterparties(name)",
          { count: "exact" },
        )
        .lte("created_at", at)
        .neq("state", "not_needed")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  return (
    <>
      <PageHeader
        title={R.title}
        description={R.about[mode]}
        actions={
          memberHas(member, OWNER) ? (
            <Link href="/settings/reminders" className={buttonVariants({ variant: "secondary" })}>
              {R.change}
            </Link>
          ) : null
        }
      />
      <SellingTabs here="reminders" />
      <div className="flex flex-col gap-5">
        {due.length === 0 ? (
          <NothingYet title={R.none} about={mode === "off" ? R.about.off : R.noneAbout} />
        ) : (
          <TableScroll
            label={R.title}
            foot={
              <Pages
                label={R.title}
                page={page}
                total={due.length}
                hrefFor={pageHref("/invoices/reminders", { sent: params.sent }, { at })}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.customer}</Th>
                  <Th className="@max-2xl:hidden">{W.due}</Th>
                  <Th numeric className="@max-xl:hidden">
                    {W.open}
                  </Th>
                  <Th>
                    <span className="sr-only">{W.remind}</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {now.map((row) => {
                  if (!row) return null;
                  const { doc, sending } = row;
                  const days = doc.due
                    ? Math.round((Date.parse(today) - Date.parse(doc.due)) / 86_400_000)
                    : 0;
                  const late = days > 0 ? words.home.daysLate(days) : R.dueIn(-days);
                  const look = days > 0 ? "font-semibold text-danger" : "text-muted";
                  return (
                    <tr key={doc.id}>
                      <Td>
                        <span className="font-semibold">{doc.paper.buyer.name}</span>
                        <span className="block">
                          <Link href={`/invoices/${doc.id}`} className={link}>
                            {W.invoice(doc.number ?? "")}
                          </Link>
                        </span>
                        <span className="block text-sm text-ink-soft @xl:hidden">
                          {show.money(doc.open, doc.currency)}
                        </span>
                        <span className={`block text-sm @2xl:hidden ${look}`}>{late}</span>
                      </Td>
                      <Td className="@max-2xl:hidden">
                        {doc.due ? show.day(doc.due) : ""}
                        <span className={`block text-sm ${look}`}>{late}</span>
                      </Td>
                      <Td numeric className="@max-xl:hidden">
                        {show.money(doc.open, doc.currency)}
                      </Td>
                      <Td>
                        <SendDialog
                          {...sending}
                          small
                          label={W.remind}
                          pdf={`/invoices/file/invoice/${doc.id}/pdf`}
                        />
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
        )}
        <TableScroll
          label={R.sent}
          head={<CardHead id="sent" title={R.sent} />}
          foot={
            <Pages
              label={R.sent}
              page={sent.page}
              total={sent.total}
              hrefFor={pageHref("/invoices/reminders", { page: params.page }, { at, name: "sent" })}
            />
          }
        >
          {sent.list.length === 0 ? (
            <p className="px-4 pb-5 text-muted sm:px-6">{R.sentNone}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{R.day}</Th>
                  <Th>{W.customer}</Th>
                  <Th className="@max-2xl:hidden">{R.how}</Th>
                  <Th>{R.state}</Th>
                </tr>
              </thead>
              <tbody>
                {sent.list.map((m) => (
                  <tr key={m.id}>
                    <Td className="align-top whitespace-nowrap">{show.shortDay(m.created_at)}</Td>
                    <Td className="align-top">
                      <span className="font-semibold">{m.counterparties?.name}</span>
                      <span className="block text-sm text-muted">
                        {m.reminder ? R.kinds.reminder : R.kinds.other}
                      </span>
                    </Td>
                    <Td className="align-top @max-2xl:hidden">
                      {R.ways[m.channel as keyof typeof R.ways]}
                      <span className="block text-sm break-words text-muted">{m.to_address}</span>
                    </Td>
                    <Td className="align-top">
                      <MessageState state={m.state} />
                      {m.state === "failed" ? (
                        <Again id={m.id} to={m.to_address} why={m.problem} />
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </TableScroll>
      </div>
    </>
  );
}
