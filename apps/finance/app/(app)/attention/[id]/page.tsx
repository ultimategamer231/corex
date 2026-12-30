import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { answerPayment, bookWork, leaveOut } from "@/app/(app)/attention/actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/action-form";
import { Fixes } from "@/components/attention/fixes";
import { Card, CardHead } from "@/components/card";
import { PhotoList } from "@/components/money/photo-list";
import { PageHeader } from "@/components/page-head";
import { OnePress } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, Td, Th } from "@/components/table";
import type { Payload } from "@/lib/attention";
import { amountOf, loadPiece, LOOK, type Piece, placeOf } from "@/lib/attention-data";
import { getShow } from "@/lib/business";
import { momentText } from "@/lib/closing";
import { fullName } from "@/lib/invoice-name";
import { loadPlaces } from "@/lib/money-forms";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.attention;
export const metadata: Metadata = { title: W.title };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };
type Fact = [label: string, value: React.ReactNode];

/** What was written down, in the words of the forms. */
function factsOf(piece: Piece, show: Show): Fact[] {
  const { kind, p, names, who } = piece;
  const place = p.account ? names.places.get(p.account) : undefined;
  const money = (minor?: number | null, currency = place?.currency) =>
    typeof minor === "number" && currency ? show.money(minor, currency) : null;
  const out = kind === "money" && p.kind === "out";
  const parts = (p.parts ?? []).map((x) => {
    const name = names.places.get(x.account)?.name ?? "";
    return (p.parts?.length ?? 0) > 1 ? `${name}, ${money(x.amount) ?? ""}` : name;
  });
  const uses = (p.uses ?? []).map((u) => {
    const invoice = piece.invoices.get(u.invoice);
    return invoice ? `${invoice.name}, ${show.money(u.amount, invoice.currency)}` : "";
  });
  const number =
    p.number && kind === "invoice"
      ? fullName(p.series ? `${p.series}-` : "", Number(p.number))
      : p.number;
  return [
    [
      kind === "money"
        ? W.who[out ? "out" : "in"]
        : kind === "contact"
          ? W.who.both
          : W.who[kind === "bill" ? "supplier" : "customer"],
      who,
    ],
    [words.contacts.kind, p.type ? words.contacts.kinds[p.type] : null],
    [words.contacts.phone, p.phone],
    [words.contacts.email, p.email],
    [W.number, number],
    [W.date, p.date ? show.day(p.date) : null],
    [W.due, p.due ? show.day(p.due) : null],
    [W.valid, p.until ? show.day(p.until) : null],
    [kind === "count" ? W.counted : W.total, amountOf(piece, names, show)],
    [W.expected, kind === "count" ? money(p.seen) : null],
    [kind === "count" ? W.place.count : W.place[out ? "out" : "in"], place?.name],
    [W.method, p.method ? words.papers.methods[p.method] : null],
    [W.forWhat, parts.filter(Boolean).join("\n")],
    [W.invoices, uses.filter(Boolean).join("\n")],
    [W.reason, p.reason],
    [W.reference, p.reference],
    [W.notes, p.memo ?? p.notes],
  ];
}

/** What the office changed before it was booked. */
function changesOf(piece: Piece, show: Show): Fact[] {
  const { p, booked, names } = piece;
  if (!booked) return [];
  const day = (d?: string | null) => (d ? show.day(d) : W.empty);
  const place = (x: Payload) => (x.account ? names.places.get(x.account)?.name : null) ?? W.empty;
  const became = (was: string, now: string) => (was === now ? null : W.from(was, now));
  return [
    [W.date, became(day(p.date), day(booked.date))],
    [W.due, became(day(p.due), day(booked.due))],
    [W.number, became(String(p.number ?? W.empty), String(booked.number ?? W.empty))],
    [W.place.in, became(place(p), place(booked))],
  ];
}

function Facts({ rows, narrow = false }: { rows: Fact[]; narrow?: boolean }) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[11rem_1fr] sm:px-6",
        narrow && "xl:grid-cols-[5.5rem_1fr]",
      )}
    >
      {rows
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
            <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** One piece of work from a device: what stands in it, why it waits, and what can be done. */
export default async function WorkPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const piece = isUuid(id) ? await loadPiece(supabase, id) : null;
  // What was booked at once is no matter for this page.
  if (!piece || (piece.state === "booked" && !piece.question && !piece.settled_at)) notFound();
  const show = await getShow();
  const { kind, p, look, problem } = piece;
  const office = memberHas(member, MANAGER);
  // OFF-03: work of somebody who may not work here any more.
  const may = office && (piece.way !== "no_access" || member.roles.includes("owner"));
  const waits = piece.state === "waiting";
  const currency = p.account ? piece.names.places.get(p.account)?.currency : undefined;
  const places =
    waits && may && (kind === "money" || kind === "payment")
      ? (await loadPlaces(supabase, false)).filter((x) => x.currency === currency)
      : [];
  const lines = p.lines ?? [];
  const said = done && done in W.done ? W.done[done as keyof typeof W.done] : null;
  const changes = changesOf(piece, show).filter(([, value]) => Boolean(value));
  return (
    <>
      <PageHeader
        title={[piece.title, piece.who].filter(Boolean).join(", ")}
        back={{ href: "/attention", label: W.title }}
        sign={<State look={LOOK[look]}>{W.states[look]}</State>}
        actions={
          piece.state === "booked" ? (
            <Link href={placeOf(piece)} className={buttonVariants({ variant: "secondary" })}>
              {W.lookAt}
            </Link>
          ) : null
        }
      />
      {said ? (
        <Alert tone="success" className="mb-5">
          {said}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card aria-labelledby="written">
            <CardHead id="written" title={W.written} line />
            <Facts rows={factsOf(piece, show)} />
            {lines.length > 0 && p.currency ? (
              <div
                className="overflow-x-auto border-t border-border"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
                tabIndex={0}
                role="region"
                aria-label={W.item}
              >
                <Table>
                  <thead>
                    <tr>
                      <Th>{W.item}</Th>
                      <Th numeric>{W.quantity}</Th>
                      <Th numeric>{`${W.price}, ${p.currency}`}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <Td>{l.description}</Td>
                        <Td numeric>{show.figure(l.quantity)}</Td>
                        <Td numeric>{show.amount(l.price, p.currency ?? "")}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            ) : null}
            <p className="border-t border-border px-4 py-3 text-[15px] text-muted sm:px-6">
              {`${W.writtenBy(piece.made_name, piece.devices?.name ?? "")}, ${await momentText(piece.happened_at, show)}.`}
              {piece.clock_wrong ? ` ${W.clockWrong}` : ""}
              {piece.after_closing ? ` ${W.afterClosing}` : ""}
              {piece.way === "file" ? ` ${W.fromFile}` : ""}
            </p>
          </Card>
          {piece.files.length > 0 || piece.photosWait > 0 ? (
            <Card aria-labelledby="photos" className="p-4 sm:p-6">
              <h2 id="photos" className="mb-3 font-display text-[19px] font-bold">
                {W.photos}
              </h2>
              <PhotoList files={piece.files} />
              {piece.photosWait > 0 ? (
                <p className="text-muted">{W.photosWait(piece.photosWait)}</p>
              ) : null}
            </Card>
          ) : null}
        </div>
        {/* On a phone what is to be done stands first. */}
        <div className="flex min-w-0 flex-col gap-5 max-xl:order-first">
          {waits ? (
            <Card aria-labelledby="wrong" className="gap-4 p-4 sm:p-6">
              <div className="flex gap-3">
                <CircleAlert className="mt-1 size-5 shrink-0 text-danger" aria-hidden="true" />
                <div>
                  <h2 id="wrong" className="font-display text-[19px] font-bold">
                    {W.wrong}
                  </h2>
                  <p className="mt-0.5">{problem}</p>
                </div>
              </div>
              {may ? (
                <>
                  <ActionForm
                    action={bookWork}
                    resetOnSuccess={false}
                    aria-label={kind === "contact" ? W.correctNow : W.correct}
                    className="border-t border-border pt-4"
                  >
                    <input type="hidden" name="id" value={id} />
                    <Fixes
                      kind={kind}
                      problem={problem ?? ""}
                      date={p.date ?? ""}
                      due={p.due ?? ""}
                      number={String(p.number ?? "")}
                      account={p.account ?? ""}
                      places={places}
                      out={p.kind === "out"}
                    />
                    <SubmitButton size="lg" pendingLabel={W.booking} className="w-full">
                      {W.book}
                    </SubmitButton>
                  </ActionForm>
                  <div className="[&>button]:w-full">
                    <ConfirmAction
                      action={leaveOut}
                      fields={{ id }}
                      triggerLabel={W.leaveOut}
                      triggerSize="lg"
                      title={W.leaveOutTitle}
                      description={W.leaveOutAbout}
                      reasonLabel={W.leaveOutWhy}
                      confirmLabel={W.leaveOut}
                    />
                  </div>
                </>
              ) : (
                <p className="border-t border-border pt-4 text-muted">
                  {office ? W.ownerDecides : W.officeLooks}
                </p>
              )}
            </Card>
          ) : null}
          {piece.question ? (
            <Card aria-labelledby="question" className="gap-4 p-4 sm:p-6">
              <div>
                <h2 id="question" className="font-display text-[19px] font-bold">
                  {W.question}
                </h2>
                <p className="mt-0.5">{W.paidTwice(piece.who)}</p>
              </div>
              {office ? (
                <>
                  <OnePress action={answerPayment} fields={{ id, same: "no" }} size="lg">
                    {W.twoPayments}
                  </OnePress>
                  <div className="[&>button]:w-full">
                    <ConfirmAction
                      action={answerPayment}
                      fields={{ id, same: "yes" }}
                      triggerLabel={W.onePayment}
                      triggerSize="lg"
                      title={W.onePaymentTitle}
                      description={W.onePaymentAbout}
                      confirmLabel={W.onePayment}
                    />
                  </div>
                </>
              ) : (
                <p className="text-muted">{W.officeLooks}</p>
              )}
            </Card>
          ) : null}
          {piece.settled_at ? (
            <Card aria-labelledby="settled">
              <CardHead id="settled" title={W.settled} line />
              <Facts
                narrow
                rows={[
                  [
                    W.settledWho,
                    W.settledBy(piece.settled_name ?? "", await momentText(piece.settled_at, show)),
                  ],
                  [W.reason, piece.reason],
                  [W.why, piece.state === "booked" ? problem : null],
                  ...changes,
                ]}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
