import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LineForms } from "@/components/bank/line-forms";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { ENTRY, entryName, loadSuggestions, requireAccount } from "@/lib/bank/data";
import { getBusiness, getShow } from "@/lib/business";
import { invoiceName } from "@/lib/invoice-name";
import { loadMoneyChoices, loadPlaces } from "@/lib/money-forms";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.lineTitle };
type Props = { params: Promise<{ id: string; line: string }> };

const near = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

const apart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));

/** One line of the bank, and everything it can be. */
export default async function LinePage({ params }: Props) {
  const { id, line: lineId } = await params;
  const [{ supabase, account }, show, business] = await Promise.all([
    requireAccount(id, "bank"),
    getShow(),
    getBusiness(),
  ]);
  if (!isUuid(lineId)) notFound();
  const line = await supabase
    .from("statement_lines")
    .select("id, day, amount_minor, text, reference, left_out_at, bank_match_lines(match_id)")
    .eq("id", lineId)
    .eq("account_id", id)
    .maybeSingle()
    .then(rows);
  if (!line) notFound();
  // Matched by now, here or by somebody else.
  if (line.bank_match_lines || line.left_out_at) redirect(`/accounts/${id}/match`);
  const amount = Number(line.amount_minor);
  const kind = amount > 0 ? "in" : "out";
  const [entries, others, choices, places, papers, suggestions, difference] = await Promise.all([
    selectAll((from, to) =>
      supabase
        .rpc("bank_open_entries", { p_account_id: id })
        .select(ENTRY)
        .gte("entry_date", near(line.day, -120))
        .lte("entry_date", near(line.day, 30))
        .order("entry_date")
        .order("entry_id")
        .order("line_no")
        .range(from, to),
    ),
    // A transfer and its fee stand near each other.
    selectAll((from, to) =>
      supabase
        .rpc("bank_open_lines", { p_account_id: id })
        .eq("state", "open")
        .neq("id", line.id)
        .gte("day", near(line.day, -31))
        .lte("day", near(line.day, 31))
        .order("day")
        .order("n")
        .range(from, to),
    ),
    loadMoneyChoices(supabase, kind),
    loadPlaces(supabase, false),
    kind === "in"
      ? selectAll((from, to) =>
          supabase
            .from("open_invoices")
            .select("id, number, prefix, series, old_number, open_minor, contact_id")
            .eq("currency", account.currency)
            .order("issue_date")
            .order("id")
            .range(from, to),
        ).then((list) =>
          list.map((i) => ({
            id: i.id ?? "",
            name: invoiceName({ ...i, number: i.number ?? null }),
            contact: i.contact_id,
            open: Number(i.open_minor),
          })),
        )
      : selectAll((from, to) =>
          supabase
            .from("open_bills")
            .select("id, number, open_minor, contact_id")
            .eq("currency", account.currency)
            .order("due_date")
            .order("id")
            .range(from, to),
        ).then((list) =>
          list.map((b) => ({
            id: b.id ?? "",
            name: b.number ?? "",
            contact: b.contact_id,
            open: Number(b.open_minor),
          })),
        ),
    loadSuggestions(supabase, id, [line.id], show, account.currency),
    loadMoneyChoices(supabase, "out"),
  ]);
  const income = kind === "in" ? choices : await loadMoneyChoices(supabase, "in");
  const fees = await supabase
    .from("chart_accounts")
    .select("id")
    .eq("key", "bank_fees")
    .maybeSingle();
  const names = new Map(
    papers.length === 0
      ? []
      : (
          await selectAll((from, to) =>
            supabase.from("counterparties").select("id, name").order("id").range(from, to),
          )
        ).map((c) => [c.id, c.name]),
  );
  const off = (minor: number) => Math.abs(minor - amount);
  const found = suggestions.get(line.id);
  return (
    <>
      <PageHeader
        title={W.lineTitle}
        back={{ href: `/accounts/${id}/match`, label: W.titleShort }}
      />
      <Card className="mb-5 max-w-3xl flex-row flex-wrap items-baseline justify-between gap-x-6 gap-y-1 p-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-sm text-muted">{show.day(line.day)}</p>
          <p className="text-[17px] font-semibold break-words">
            {line.text || line.reference || W.line}
          </p>
          {line.reference && line.text ? (
            <p className="text-sm text-muted">{line.reference}</p>
          ) : null}
        </div>
        <p className="font-display text-2xl font-bold">{show.money(amount, account.currency)}</p>
      </Card>
      <LineForms
        id={crypto.randomUUID()}
        account={{ id, currency: account.currency }}
        line={{ id: line.id, amount, text: line.text }}
        main={business.main_currency}
        country={business.country}
        entries={entries
          .map((e) => ({
            key: `${e.entry_id} ${e.line_no}`,
            name: entryName(e),
            day: e.entry_date,
            amount: Number(e.amount),
          }))
          .sort((a, b) => off(a.amount) - off(b.amount) || (a.day < b.day ? 1 : -1))}
        others={others
          .map((l) => ({
            key: l.id,
            name: l.text || l.reference || W.line,
            day: l.day,
            amount: Number(l.amount),
          }))
          .sort((a, b) => apart(a.day, line.day) - apart(b.day, line.day))}
        picked={
          found && (found.kind === "entry" || found.kind === "different")
            ? (JSON.parse(found.fields.entries ?? "[]") as { entry: string; line: number }[]).map(
                (e) => `${e.entry} ${e.line}`,
              )
            : []
        }
        start={found?.fields ?? {}}
        categories={choices.categories}
        differences={{
          in: income.categories,
          out: difference.categories,
          usual: fees.data?.id ?? "",
        }}
        people={choices.people}
        places={places.filter((p) => p.id !== id)}
        papers={papers
          .map((p) => ({
            id: p.id,
            name: [p.name, names.get(p.contact ?? "")].filter(Boolean).join(", "),
            open: p.open,
          }))
          .sort(
            (a, b) => Math.abs(a.open - Math.abs(amount)) - Math.abs(b.open - Math.abs(amount)),
          )}
      />
    </>
  );
}
