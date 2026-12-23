import { money, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { Button } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import { ArrowLeft, CircleCheck, UserSearch } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { invoiceLabel } from "@/components/invoice-table";
import { PaymentForm } from "@/components/payment-form";
import { requireEdition } from "@/lib/edition";
import { getSettings } from "@/lib/org";
import { owesText, searchWords } from "@/lib/people";
import { rows } from "@/lib/queries";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";
import type { SchoolDb } from "@/lib/supabase";

export const metadata: Metadata = { title: "Record a payment" };

type Props = { searchParams: Promise<{ q?: string; student?: string; invoice?: string }> };

/** Two steps: find the student, then type what they paid on an open invoice. */
export default async function NewPaymentPage({ searchParams }: Props) {
  requireEdition("highschool");
  const rules = await getRules();
  const { supabase } = await requireRoles(rules.moneyEditors);
  const params = await searchParams;
  return isUuid(params.student) ? (
    <PayFor
      db={supabase}
      studentId={params.student}
      invoiceId={params.invoice}
      wait={rules.paymentsWait}
    />
  ) : (
    <FindStudent db={supabase} q={params.q} />
  );
}

const Back = ({ href, children }: { href: string; children: string }) => (
  <Link
    href={href}
    className="mb-1 inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
  >
    <ArrowLeft aria-hidden="true" className="size-4" />
    {children}
  </Link>
);

const SHOWN = 12;

async function FindStudent({ db, q }: { db: SchoolDb; q: string | undefined }) {
  const words = searchWords(q);
  let query = db
    .from("student_directory")
    .select("id, student_number, first_name, middle_name, last_name, class, balances", {
      count: "exact",
    });
  for (const w of words) query = query.like("search_text", `%${w}%`);
  const { data, count, error } = words.length
    ? await query.order("last_name").order("first_name").order("id").limit(SHOWN)
    : { data: [], count: 0, error: null };
  if (error) throw new Error(error.message);
  return (
    <>
      <Back href="/payments">Payments</Back>
      <PageHeader title="Record a payment" description="Who is it for?" />
      <div className="flex max-w-2xl flex-col gap-5">
        <form role="search" aria-label="Find the student" className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="q">Name or student number</Label>
            <Input id="q" name="q" type="search" defaultValue={q ?? ""} />
          </div>
          <Button type="submit">Search</Button>
        </form>
        {words.length > 0 && data.length === 0 ? (
          <EmptyState
            icon={<UserSearch />}
            title="No student found"
            description="Check the spelling, or use the student number."
          />
        ) : null}
        {data.length > 0 ? (
          <ul aria-label="Students found" className="flex flex-col gap-2.5">
            {data.map((s) => {
              const name = personName({
                first_name: s.first_name ?? "",
                middle_name: s.middle_name,
                last_name: s.last_name ?? "",
              });
              const owes = owesText(s.balances);
              return (
                <li key={s.id}>
                  <Link
                    href={`/payments/new?student=${s.id ?? ""}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-background px-4 py-3 transition-colors duration-150 hover:border-primary"
                  >
                    <Initials name={name} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{name}</span>
                      <span className="block text-sm text-muted">
                        {[s.class, s.student_number].filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <span className="text-[15px] font-semibold tabular-nums max-sm:w-full max-sm:pl-12">
                      {owes ? `Owes ${owes}` : "Paid up"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        {(count ?? 0) > SHOWN ? (
          <p className="text-muted">{count} students match. Type more of the name to see fewer.</p>
        ) : null}
      </div>
    </>
  );
}

async function PayFor({
  db,
  studentId,
  invoiceId,
  wait,
}: {
  db: SchoolDb;
  studentId: string;
  invoiceId: string | undefined;
  /** Everything but cash waits for a check. */
  wait: boolean;
}) {
  const [student, invoices, { timezone }] = await Promise.all([
    db
      .from("student_directory")
      .select("id, first_name, middle_name, last_name, class")
      .eq("id", studentId)
      .maybeSingle()
      .then(rows),
    db
      .from("invoices")
      .select("id, number, currency")
      .eq("party_type", "student")
      .eq("party_id", studentId)
      .in("status", ["issued", "partially_paid"])
      .order("number")
      .then(rows),
    getSettings(),
  ]);
  if (!student) notFound();
  const ids = invoices.map((i) => i.id);
  const [balances, checks] = ids.length
    ? await Promise.all([
        db
          .from("invoice_balances")
          .select("invoice_id, total_minor, paid_minor")
          .in("invoice_id", ids)
          .then(rows),
        db
          .from("payment_checks")
          .select("invoice_id, amount_minor")
          .in("invoice_id", ids)
          .eq("status", "waiting")
          .then(rows),
      ])
    : [[], []];
  const open = invoices.map((i) => {
    const b = balances.find((x) => x.invoice_id === i.id);
    const waiting = checks
      .filter((c) => c.invoice_id === i.id)
      .reduce((sum, c) => sum + c.amount_minor, 0);
    return { ...i, waiting, left: (b?.total_minor ?? 0) - (b?.paid_minor ?? 0) - waiting };
  });
  const invoice = open.find((i) => i.id === invoiceId) ?? open.find((i) => i.left > 0) ?? open[0];
  const name = personName({
    first_name: student.first_name ?? "",
    middle_name: student.middle_name,
    last_name: student.last_name ?? "",
  });
  return (
    <>
      <Back href="/payments/new">Another student</Back>
      <PageHeader
        title="Record a payment"
        description={[name, student.class].filter(Boolean).join(", ")}
      />
      {!invoice ? (
        <EmptyState
          icon={<CircleCheck />}
          title="Nothing to pay"
          description={`${name} has no open invoice.`}
        />
      ) : (
        <div className="flex max-w-2xl flex-col gap-5">
          {open.length > 1 ? (
            <TabLinks
              label="Open invoices"
              tabs={open.map((i) => ({
                href: `/payments/new?student=${studentId}&invoice=${i.id}`,
                label: `${money(i.left, i.currency)} on ${invoiceLabel(i.number)}`,
                active: i.id === invoice.id,
              }))}
            />
          ) : null}
          <p className="text-[17px]">
            <strong>{money(invoice.left, invoice.currency)}</strong> left to pay on{" "}
            {invoiceLabel(invoice.number)}.{" "}
            {invoice.waiting > 0
              ? `Another ${money(invoice.waiting, invoice.currency)} waits for a check.`
              : ""}
          </p>
          {invoice.left > 0 ? (
            <>
              <PaymentForm
                key={invoice.id}
                invoiceId={invoice.id}
                currency={invoice.currency}
                today={todayIso(timezone)}
                list
              />
              {wait ? (
                <p className="text-[15px] text-ink-soft">
                  Cash counts at once and gets a receipt. Mobile money and bank transfers wait until
                  you have checked that the money arrived.
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </>
  );
}
