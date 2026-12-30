import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { RateField } from "@/components/rate-field";
import { ConfirmAction } from "@/components/action-form";
import { Section } from "@corex/product/components/section";
import { invoiceName } from "@/lib/invoice-name";
import { loadAccounts, loadCategories, METHODS } from "@/lib/finance";
import { date, money, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { invoiceStatus } from "@corex/product/invoices";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import {
  addLine,
  issueInvoice,
  recordPayment,
  removeLine,
  voidInvoice,
  voidPayment,
} from "../actions";

export const metadata: Metadata = { title: "Invoice" };

type At = { lines?: string; payments?: string };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<At> };

export default async function InvoicePage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { lines: linePage, payments: paymentPage } = await searchParams;
  const at: At = { lines: linePage, payments: paymentPage };
  const settings = await getSettings();
  const invoice = await supabase
    .from("sales_invoices")
    .select(
      "id, number, series, old_number, currency, status, due_date, total_minor, paid_minor, counterparties(name), sales_lines(id, line_no, description, quantity, unit_price_minor, amount_minor)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!invoice) notFound();
  const lines = invoice.sales_lines.sort((a, b) => a.line_no - b.line_no);
  const [payments, accounts, categories] = await Promise.all([
    supabase
      .from("allocations")
      .select(
        "amount_minor, sales_payments!inner(id, method, status, receipt_id, receipt_number, created_at, money_entries!inner(entry_date, reference))",
      )
      .eq("invoice_id", id)
      .then(rows),
    loadAccounts(supabase),
    loadCategories(supabase),
  ]);
  payments.sort((a, b) =>
    `${a.sales_payments.money_entries.entry_date} ${a.sales_payments.created_at}`.localeCompare(
      `${b.sales_payments.money_entries.entry_date} ${b.sales_payments.created_at}`,
    ),
  );
  const c = invoice.currency;
  const total = Number(invoice.total_minor);
  const paid = Number(invoice.paid_minor);
  const due = total - paid;
  const draft = invoice.status === "draft";
  const s = invoiceStatus(invoice.status);
  const payable = ["issued", "partially_paid"].includes(invoice.status) && due > 0;
  const intoAccounts = accounts.filter((a) => a.active && a.currency === c);
  const income = categories.filter((x) => x.type === "income" && x.active);

  return (
    <>
      <PageHeader
        title={invoice.number ? `Invoice ${invoiceName(invoice)}` : "Draft invoice"}
        description={`${invoice.counterparties?.name ?? ""} · ${c} · due ${date(invoice.due_date, settings.timezone)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={s.variant}>{s.label}</Badge>
            {invoice.number ? (
              <a
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={`/invoices/${id}/pdf`}
              >
                Invoice PDF
              </a>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-col gap-10">
        <Section title="Lines" id="lines">
          {lines.length === 0 ? (
            <p className="text-muted">No lines yet. Add what you are billing for below.</p>
          ) : (
            <TableScroll
              label="Invoice lines"
              foot={
                <Pages
                  label="Invoice lines"
                  page={pageFrom(at.lines)}
                  total={lines.length}
                  hrefFor={pageHref(`/invoices/${id}`, at, { name: "lines" })}
                />
              }
            >
              <Table>
                <thead>
                  <tr>
                    <Th>Description</Th>
                    <Th className="text-right">Quantity</Th>
                    <Th className="text-right">Unit price</Th>
                    <Th className="text-right">Amount</Th>
                    {draft ? (
                      <Th>
                        <span className="sr-only">Remove</span>
                      </Th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {pageOf(lines, pageFrom(at.lines)).map((l) => (
                    <tr key={l.id}>
                      <Td>{l.description}</Td>
                      <Td className="text-right">{Number(l.quantity)}</Td>
                      <Td className="text-right whitespace-nowrap">
                        {money(l.unit_price_minor, c)}
                      </Td>
                      <Td className="text-right whitespace-nowrap">{money(l.amount_minor, c)}</Td>
                      {draft ? (
                        <Td className="text-right">
                          <ConfirmAction
                            action={removeLine}
                            fields={{ id, line: String(l.line_no) }}
                            triggerLabel={`Remove ${l.description}`}
                            title="Remove this line?"
                            description={l.description}
                            confirmLabel="Remove"
                          />
                        </Td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <Td>Total</Td>
                    <Td />
                    <Td />
                    <Td className="text-right whitespace-nowrap">{money(total, c)}</Td>
                    {draft ? <Td /> : null}
                  </tr>
                  {draft ? null : (
                    <>
                      <tr>
                        <Td>Paid</Td>
                        <Td />
                        <Td />
                        <Td className="text-right whitespace-nowrap">{money(paid, c)}</Td>
                      </tr>
                      <tr>
                        <Td>Balance due</Td>
                        <Td />
                        <Td />
                        <Td className="text-right whitespace-nowrap">
                          {money(invoice.status === "void" ? 0 : due, c)}
                        </Td>
                      </tr>
                    </>
                  )}
                </tfoot>
              </Table>
            </TableScroll>
          )}
          {draft ? (
            <div className="flex flex-col gap-4">
              <ActionForm
                action={addLine}
                aria-label="Add a line"
                className="max-w-3xl rounded-xl border border-border bg-background p-5"
              >
                <input type="hidden" name="invoice_id" value={id} />
                <input type="hidden" name="currency" value={c} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField name="description" label="Description" required>
                    <Input />
                  </FormField>
                  <FormField name="quantity" label="Quantity" required>
                    <Input inputMode="decimal" defaultValue="1" />
                  </FormField>
                  <FormField name="unit_price" label={`Unit price (${c})`} required>
                    <Input inputMode="decimal" />
                  </FormField>
                  <FormField name="account_id" label="Income category" required>
                    <Select defaultValue={income.find((x) => x.key === "sales")?.id ?? ""}>
                      <option value="">Choose a category</option>
                      {income.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </div>
                <div>
                  <SubmitButton variant="secondary">Add line</SubmitButton>
                </div>
              </ActionForm>
              {lines.length > 0 ? (
                <div>
                  <ConfirmAction
                    action={issueInvoice}
                    fields={{ id }}
                    triggerLabel="Issue invoice"
                    triggerVariant="accent"
                    title="Issue this invoice?"
                    description={`It gets the next invoice number and its lines can no longer change. Total ${money(total, c)}.`}
                    confirmLabel="Issue invoice"
                    variant="primary"
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </Section>

        {draft ? null : (
          <Section title="Payments" id="payments">
            {payments.length === 0 ? (
              <p className="text-muted">No payments yet.</p>
            ) : (
              <TableScroll
                label="Payments"
                foot={
                  <Pages
                    label="Payments"
                    page={pageFrom(at.payments)}
                    total={payments.length}
                    hrefFor={pageHref(`/invoices/${id}`, at, { name: "payments" })}
                  />
                }
              >
                <Table>
                  <thead>
                    <tr>
                      <Th>Date</Th>
                      <Th>Method</Th>
                      <Th className="text-right">Amount</Th>
                      <Th>Receipt</Th>
                      <Th>
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageOf(payments, pageFrom(at.payments)).map(
                      ({ amount_minor, sales_payments: p }) => (
                        <tr key={p.id}>
                          <Td className="whitespace-nowrap">
                            {date(p.money_entries.entry_date, settings.timezone)}
                          </Td>
                          <Td>
                            {METHODS[p.method as keyof typeof METHODS] ?? p.method}
                            {p.money_entries.reference ? (
                              <p className="text-sm text-muted">{p.money_entries.reference}</p>
                            ) : null}
                          </Td>
                          <Td className="text-right whitespace-nowrap">{money(amount_minor, c)}</Td>
                          <Td>
                            <a
                              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
                              href={`/invoices/receipts/${p.receipt_id}/pdf`}
                            >
                              RCT-{String(p.receipt_number).padStart(6, "0")}
                            </a>
                            {p.status === "void" ? (
                              <Badge variant="danger" className="ml-2">
                                Void
                              </Badge>
                            ) : null}
                          </Td>
                          <Td className="text-right">
                            {p.status === "posted" ? (
                              <ConfirmAction
                                action={voidPayment}
                                fields={{ id: p.id }}
                                triggerLabel="Void payment"
                                title="Void this payment?"
                                description="The receipt stays on record marked void, the invoice balance goes back up and the money is booked back."
                                confirmLabel="Void payment"
                                reasonLabel="Reason"
                              />
                            ) : null}
                          </Td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </Table>
              </TableScroll>
            )}
            {payable ? (
              intoAccounts.length === 0 ? (
                <p className="text-muted">Add a {c} account to record payments for this invoice.</p>
              ) : (
                <ActionForm
                  action={recordPayment}
                  aria-label="Record a payment"
                  className="max-w-3xl rounded-xl border border-border bg-background p-5"
                >
                  <h3 className="text-lg font-bold">Record a payment</h3>
                  <input type="hidden" name="payment_id" value={crypto.randomUUID()} />
                  <input type="hidden" name="invoice_id" value={id} />
                  <input type="hidden" name="currency" value={c} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      name="amount"
                      label={`Amount (${c})`}
                      required
                      hint={`Balance due ${money(due, c)}`}
                    >
                      <Input inputMode="decimal" />
                    </FormField>
                    <FormField name="date" label="Date received" required>
                      <Input
                        type="date"
                        defaultValue={todayIso(settings.timezone)}
                        max={todayIso(settings.timezone)}
                      />
                    </FormField>
                    <FormField name="method" label="Method" required>
                      <Select defaultValue="">
                        <option value="">Choose how it was paid</option>
                        {Object.entries(METHODS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField name="account_id" label="Paid into" required>
                      <Select defaultValue={intoAccounts.length === 1 ? intoAccounts[0]?.id : ""}>
                        <option value="">Choose an account</option>
                        {intoAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField
                      name="reference"
                      label="Reference"
                      hint="Mobile money or bank reference"
                    >
                      <Input />
                    </FormField>
                    {c === settings.baseCurrency ? null : (
                      <RateField
                        main={settings.baseCurrency}
                        other={c}
                        hint="Leave empty to use the latest rate in Settings."
                      />
                    )}
                  </div>
                  <div>
                    <SubmitButton variant="accent" pendingLabel="Recording">
                      Record payment
                    </SubmitButton>
                  </div>
                </ActionForm>
              )
            ) : null}
            {invoice.status !== "void" &&
            !payments.some((p) => p.sales_payments.status === "posted") ? (
              <div>
                <ConfirmAction
                  action={voidInvoice}
                  fields={{ id }}
                  triggerLabel="Void invoice"
                  title="Void this invoice?"
                  description="It stays on record marked void and no longer counts as owed."
                  confirmLabel="Void invoice"
                  reasonLabel="Reason"
                />
              </div>
            ) : null}
          </Section>
        )}
      </div>
    </>
  );
}
