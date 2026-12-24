import { money, todayIso } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { FileDown, LockKeyhole, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { TypeAndAmount } from "@/components/giving-parts";
import { Meter } from "@/components/meter";
import { shortDay } from "@/lib/door";
import { CURRENCY_NAME, inOrder, METHOD, methodWord } from "@/lib/giving";
import { getChurch, getMyGiving, requireMe } from "@/lib/my";
import { type MyGift, ownStatement, spokenCode, yearsToShow } from "@/lib/my-page";
import { sentMoney } from "../../actions";

export const metadata: Metadata = { title: "Giving" };

export default async function MyGivingPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const [church, me, params] = await Promise.all([getChurch(), requireMe(), searchParams]);
  const today = todayIso(church.timezone);
  const years = yearsToShow(today);
  const year = years.find((y) => y === params.year) ?? years[0] ?? "";
  const giving = await getMyGiving(year);
  if (!giving)
    return (
      <>
        <h1 className="font-display text-[26px] leading-tight font-extrabold">My giving</h1>
        <Card className="items-center gap-3 px-5 py-7 text-center">
          <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-tint text-primary-dark">
            <LockKeyhole aria-hidden="true" className="size-7" />
          </span>
          <h2 className="text-xl font-bold">Closed on this phone</h2>
          <p className="text-[17px] text-ink-soft">
            So nobody else can read what you give, the treasurer opens this page with you, once.
            Show or read them this number:
          </p>
          <p className="font-display text-4xl font-extrabold tracking-wide tabular-nums">
            {spokenCode(me.giving_code ?? "")}
          </p>
          {/* A plain link: it asks the server again. */}
          <a href="/my/giving" className={buttonVariants({ variant: "secondary" })}>
            It is open now
          </a>
        </Card>
      </>
    );
  const { total } = ownStatement(me, giving.gifts);
  const currencies = inOrder(church.currencies);
  const shown = inOrder(["LRD", "USD"]).filter((c) => currencies.includes(c) || total[c] !== 0);
  return (
    <>
      <div>
        <h1 className="font-display text-[26px] leading-tight font-extrabold">
          My giving in {year}
        </h1>
        <p className="text-[15px] text-ink-soft">
          {giving.pastors_see
            ? "Only you, the treasurer and the pastors can see this."
            : "Only you and the treasurer can see this."}
        </p>
      </div>
      <TabLinks
        label="Year"
        tabs={years.map((y) => ({
          href: y === years[0] ? "/my/giving" : `/my/giving?year=${y}`,
          label: y,
          active: y === year,
        }))}
      />
      <dl className="grid grid-cols-2 gap-3">
        {shown.map((c) => (
          <Card key={c} className="min-w-0 gap-0.5 p-4">
            <dt className="text-sm text-ink-soft">{CURRENCY_NAME[c]}</dt>
            <dd className="font-display text-xl font-extrabold break-words tabular-nums min-[390px]:text-2xl">
              {money(total[c], c)}
            </dd>
          </Card>
        ))}
      </dl>
      {giving.pledges.length > 0 ? (
        <Card className="p-4">
          <h2 className="text-lg font-bold">My pledges</h2>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {giving.pledges.map((p) => (
              <li key={`${p.campaign}${p.currency}`} className="flex flex-col gap-1.5 py-3">
                <span className="font-semibold break-words">
                  {p.campaign}
                  {p.finished ? <span className="font-normal text-muted">, finished</span> : null}
                </span>
                <span className="text-[15px] text-ink-soft tabular-nums">
                  {money(p.paid, p.currency)} of {money(p.promised, p.currency)} paid,{" "}
                  {money(p.left_minor, p.currency)} left
                </span>
                <Meter percent={(p.paid / p.promised) * 100} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card className="p-4">
        <h2 className="text-lg font-bold">Latest</h2>
        {giving.gifts.length === 0 ? (
          <p className="text-[15px] text-muted">
            Nothing with your name in {year}. Envelopes and payments appear here.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle">
            {giving.gifts.map((g) => (
              <Gift key={g.id} gift={g} />
            ))}
          </ul>
        )}
      </Card>
      <a
        href={`/my/giving/pdf?year=${year}`}
        target="_blank"
        rel="noreferrer"
        className={buttonVariants({ variant: "secondary", size: "lg" })}
      >
        <FileDown aria-hidden="true" />
        Giving statement (PDF)
      </a>
      <FormDialog
        trigger={
          <>
            <Smartphone aria-hidden="true" />I sent mobile money
          </>
        }
        variant="accent"
        size="lg"
        title="I sent mobile money"
        description="First send it to the church's own number or account. Then write it here."
        action={sentMoney}
        submit="Tell the treasurer"
      >
        <input type="hidden" name="id" value={randomUUID()} />
        <TypeAndAmount
          types={giving.types.map((t) => ({ ...t, active: true }))}
          currencies={currencies}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField name="method" label="Sent with" required>
            <Select defaultValue="">
              <option value="">Choose</option>
              {Object.entries(METHOD).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="date" label="Day" required>
            <Input type="date" defaultValue={today} max={today} />
          </FormField>
        </div>
        <FormField
          name="reference"
          label="Number of the payment"
          hint="It is in the message you got after sending."
          required
        >
          <Input autoComplete="off" maxLength={60} />
        </FormField>
      </FormDialog>
      <p className="-mt-1 text-center text-[15px] text-ink-soft">
        The treasurer checks it before it counts.
      </p>
    </>
  );
}

function Gift({ gift: g }: { gift: MyGift }) {
  const lost = g.status === "rejected";
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-semibold break-words">{g.type}</p>
        <p className="text-sm text-ink-soft">
          {shortDay(g.given_on)}, {methodWord(g.method)}
        </p>
        {lost ? (
          <p className="text-sm break-words text-ink-soft">
            {g.reason}. Ask the treasurer if this is not right.
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <p className={lost ? "text-muted line-through" : "font-semibold tabular-nums"}>
          {money(g.amount_minor, g.currency)}
        </p>
        {lost ? (
          <Badge variant="danger">Not found</Badge>
        ) : g.counts ? null : (
          <Badge variant="warning">Being checked</Badge>
        )}
      </div>
    </li>
  );
}
