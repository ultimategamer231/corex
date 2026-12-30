import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money } from "@corex/product/format";
import { signedFileUrl } from "@/lib/files";
import { isUuid } from "@corex/product/ids";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { voidEntry } from "../actions";

export const metadata: Metadata = { title: "Transaction" };

const TYPES = { in: "Income", out: "Expense", transfer: "Transfer" } as const;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

export default async function TransactionPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const settings = await getSettings();
  const t = await supabase
    .from("money_entries")
    .select(
      "id, kind, for_kind, entry_date, amount_minor, currency, rate, rate_divides, base_minor, memo, status, void_reason, voided_at, account:accounts!money_entries_account_id_fkey(name), to_account:accounts!money_entries_to_account_id_fkey(name), money_entry_parts(line_no, chart_accounts(name)), counterparties(name), money_files(file_id), sales_payments(allocations(invoice_id))",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!t) {
    // Before the ledger a reversal was an entry of its own; an old link leads to its original.
    const old = await supabase
      .from("transactions")
      .select("reversal_of_id")
      .eq("id", id)
      .maybeSingle()
      .then(rows);
    if (old?.reversal_of_id) redirect(`/transactions/${old.reversal_of_id}`);
    notFound();
  }
  const files = (await Promise.all(t.money_files.map((f) => signedFileUrl(f.file_id)))).filter(
    (url) => url !== null,
  );
  const invoiceId = t.sales_payments?.allocations[0]?.invoice_id;
  const parts = t.money_entry_parts
    .sort((a, b) => a.line_no - b.line_no)
    .map((p) => p.chart_accounts?.name)
    .filter(Boolean);
  const canVoid =
    memberHas(member, MANAGER) && t.status === "posted" && t.for_kind !== "sales_payment";
  const main = settings.baseCurrency;
  const rate = t.rate_divides
    ? `${Number(t.rate)} ${t.currency} for 1 ${main}`
    : `${Number(t.rate)} ${main} for 1 ${t.currency}`;
  const details: [string, React.ReactNode][] = [
    ["Date", date(t.entry_date, settings.timezone)],
    ["Amount", money(t.amount_minor, t.currency)],
    ...(t.currency === settings.baseCurrency
      ? []
      : ([
          [
            `In ${settings.baseCurrency}`,
            `${money(t.base_minor, settings.baseCurrency)} at ${rate}`,
          ],
        ] as [string, React.ReactNode][])),
    [t.kind === "transfer" ? "From account" : "Account", t.account?.name ?? ""],
    ...(t.kind === "transfer"
      ? ([["To account", t.to_account?.name ?? ""]] as [string, React.ReactNode][])
      : ([
          ["Category", invoiceId ? "Payment of an invoice" : parts.join(", ")],
          [t.kind === "in" ? "Customer" : "Vendor", t.counterparties?.name ?? "None"],
        ] as [string, React.ReactNode][])),
    ["Note", t.memo ?? "None"],
  ];

  return (
    <>
      <PageHeader
        title={TYPES[t.kind as keyof typeof TYPES]}
        description={t.status === "void" ? `Void: ${t.void_reason}` : undefined}
        actions={
          canVoid ? (
            <ConfirmAction
              action={voidEntry}
              fields={{ id: t.id }}
              triggerLabel="Void entry"
              title="Void this entry?"
              description="The same amount is booked back, so the balance is right again. Both stay in the history."
              confirmLabel="Void entry"
              reasonLabel="Reason"
            />
          ) : null
        }
      />
      <div className="flex max-w-2xl flex-col gap-5">
        {(await searchParams).saved ? <Alert tone="success">Entry saved.</Alert> : null}
        {invoiceId ? (
          <Alert tone="info">This entry is an invoice payment. Void it from the invoice.</Alert>
        ) : null}
        <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-border bg-background p-5 sm:grid-cols-[12rem_1fr]">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold text-ink-soft">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className="contents">
            <dt className="font-semibold text-ink-soft">Status</dt>
            <dd>
              {t.status === "void" ? (
                <>
                  <Badge variant="danger">Void</Badge>{" "}
                  <span>{`Booked back on ${date(t.voided_at, settings.timezone)}`}</span>
                </>
              ) : (
                <Badge variant="brand">Posted</Badge>
              )}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-4">
          {files.map((url, n) => (
            <a
              key={url}
              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              Open the receipt{files.length > 1 ? ` ${n + 1}` : ""}
            </a>
          ))}
          {invoiceId ? (
            <Link
              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
              href={`/invoices/${invoiceId}`}
            >
              Open the invoice
            </Link>
          ) : null}
          <Link
            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
            href="/transactions"
          >
            Back to transactions
          </Link>
        </div>
      </div>
    </>
  );
}
