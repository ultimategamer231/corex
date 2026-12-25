"use client";

import type { Currency } from "@corex/core/money";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { Button } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import {
  Banknote,
  BedDouble,
  CircleCheck,
  Clock,
  Minus,
  Plus,
  UtensilsCrossed,
} from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Note } from "@/components/bits";
import { Choice } from "@/components/choice";
import type { FormAction } from "@/components/state-button";
import { Tick } from "@/components/tick";
import { CURRENCY_NAMES, type Method, METHODS, rateWords, typedMinor } from "@/lib/money";
import {
  HOW,
  type How,
  type MenuItem,
  menuParts,
  type OrderLine,
  type SigningRoom,
  toAsk,
  totalOf,
} from "@/lib/orders";

type Props = {
  action: FormAction;
  /** Without internet only cash can be taken. */
  offline?: boolean;
  mayLook?: boolean;
  menu: readonly MenuItem[];
  rooms: readonly SigningRoom[];
  currency: Currency;
  rate: number | null;
  /** The bill that was open already, with what is on it. */
  order?: { id: string; place: string; lines: readonly OrderLine[] };
  /** Takes a line off that was saved before; not without internet. */
  takeBack?: FormAction;
};

/** The menu on the left, the bill of a table on the right. */
export function OrderForm({
  action,
  offline = false,
  mayLook = false,
  menu,
  rooms,
  currency,
  rate,
  order,
  takeBack,
}: Props) {
  // The same press twice, or again after an answer that got lost, is one bill and one payment.
  const [ids] = useState(() => ({
    order: order?.id ?? crypto.randomUUID(),
    payment: crypto.randomUUID(),
  }));
  const parts = menuParts(menu);
  const [part, setPart] = useState(parts[0] ?? "");
  const [chosen, setChosen] = useState<{ id: string; item: string; count: number }[]>([]);
  const [how, setHow] = useState<How>("pay");
  const [stay, setStay] = useState("");
  const add = (item: string, by: 1 | -1) =>
    setChosen((list) =>
      list.some((l) => l.item === item)
        ? list
            .map((l) => (l.item === item ? { ...l, count: Math.min(99, l.count + by) } : l))
            .filter((l) => l.count > 0)
        : by > 0
          ? [...list, { id: crypto.randomUUID(), item, count: 1 }]
          : list,
    );
  const known = new Map(menu.map((m) => [m.id, m]));
  const fresh = chosen.flatMap((l) => {
    const m = known.get(l.item);
    return m ? [{ ...l, name: m.name, price_minor: m.price_minor }] : [];
  });
  const total = totalOf(order?.lines ?? []) + totalOf(fresh);
  const things = [...(order?.lines ?? []), ...fresh].reduce((n, l) => n + l.count, 0);
  const room = rooms.find((r) => r.stay === stay);
  if (menu.length === 0)
    return (
      <EmptyState
        icon={<UtensilsCrossed />}
        title="The menu is empty"
        description="The Manager or the Owner adds food, drinks and prices on the page Menu."
      />
    );
  return (
    <ActionForm
      action={action}
      aria-label="Bill"
      resetOnSuccess={false}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:[&>:is([role=alert],[role=status])]:col-span-2"
    >
      <input type="hidden" name="id" value={ids.order} />
      <input type="hidden" name="payment" value={ids.payment} />
      <input type="hidden" name="started" value={order ? "true" : ""} />
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          fresh.map(({ id, item, count, price_minor }) => ({ id, item, count, told: price_minor })),
        )}
      />
      <section aria-label="Menu" className="min-w-0">
        <div className="-mx-4 mb-4 overflow-x-auto border-b border-border-strong/40 px-4 md:mx-0 md:px-0">
          <div className="flex">
            {parts.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === part}
                onClick={() => setPart(p)}
                className={cn(
                  "min-h-12 shrink-0 cursor-pointer border-b-[3px] px-3.5 text-[15px] font-semibold whitespace-nowrap focus-visible:-outline-offset-2",
                  p === part
                    ? "border-primary text-primary"
                    : "border-transparent text-ink-soft hover:border-border-strong hover:text-ink",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {menu
            .filter((m) => m.part === part)
            .map((m) => {
              const count = chosen.find((l) => l.item === m.id)?.count ?? 0;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={m.sold_out}
                    onClick={() => add(m.id, 1)}
                    className={cn(
                      "flex min-h-18 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left",
                      m.sold_out
                        ? "border-border-strong/40 bg-surface-muted text-ink-soft"
                        : "cursor-pointer",
                      !m.sold_out &&
                        (count > 0
                          ? "border-primary bg-tint"
                          : "border-border-strong/40 bg-background hover:border-primary"),
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-anywhere">{m.name}</span>
                      <span className="block text-[15px] text-ink-soft tabular-nums">
                        {money(m.price_minor, currency)}
                      </span>
                    </span>
                    {m.sold_out ? (
                      <Badge>Sold out</Badge>
                    ) : count > 0 ? (
                      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground tabular-nums">
                        {count}
                        <span className="sr-only"> on the bill</span>
                      </span>
                    ) : (
                      <Plus aria-hidden="true" className="size-5 shrink-0 text-primary" />
                    )}
                  </button>
                </li>
              );
            })}
        </ul>
        {things > 0 ? (
          <a
            href="#bill"
            className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] mt-4 flex min-h-13 items-center justify-between gap-3 rounded-xl bg-primary px-4 font-semibold text-primary-foreground shadow-lg md:bottom-4 xl:hidden"
          >
            <span>
              {things} {things === 1 ? "thing" : "things"}, {money(total, currency)}
            </span>
            <span className="underline underline-offset-4">See the bill</span>
          </a>
        ) : null}
      </section>
      <Panel id="bill" title="This bill" className="scroll-mt-24 xl:sticky xl:top-24">
        <div className="flex flex-col gap-5">
          <FormField name="place" label="Table" required>
            <Input
              defaultValue={order?.place}
              maxLength={40}
              autoComplete="off"
              placeholder="For example: Table 4"
            />
          </FormField>
          {things === 0 ? (
            <p className="text-[15px] text-ink-soft">Press what the guests want on the menu.</p>
          ) : (
            <ul className="-my-1 flex flex-col divide-y divide-border-strong/40">
              {(order?.lines ?? []).map((l) => (
                <BillRow key={l.id} line={l} currency={currency}>
                  {takeBack ? (
                    // This form has its own answer; the bill around it must not be sent with it.
                    <div onSubmit={(e) => e.stopPropagation()}>
                      <ConfirmAction
                        action={takeBack}
                        fields={{ id: l.id }}
                        triggerVariant="ghost"
                        triggerLabel={
                          <>
                            Take off<span className="sr-only"> {l.name}</span>
                          </>
                        }
                        title={`Take ${l.name} off the bill?`}
                        description={
                          order?.lines.length === 1
                            ? "Nothing else is saved on this bill, so the bill is cancelled. The Manager sees it with your name and the reason."
                            : "The Manager sees it with your name and the reason."
                        }
                        reasonLabel="Why?"
                        confirmLabel="Take it off"
                      />
                    </div>
                  ) : null}
                </BillRow>
              ))}
              {fresh.map((l) => (
                <BillRow key={l.id} line={l} currency={currency} fresh={Boolean(order)}>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => add(l.item, -1)}
                    aria-label={`One ${l.name} less`}
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                </BillRow>
              ))}
            </ul>
          )}
          <p className="flex items-center justify-between gap-3 border-t-2 border-border-strong pt-3">
            <span className="font-bold">Total</span>
            <span className="font-display text-2xl font-bold tabular-nums" aria-live="polite">
              {money(total, currency)}
            </span>
          </p>
          <Choice
            name="how"
            label="How is it paid?"
            value={how}
            onChange={setHow}
            options={(Object.keys(HOW) as How[]).map((value) => ({ value, label: HOW[value] }))}
          />
          {how === "pay" ? (
            <PayFields
              due={total}
              currency={currency}
              rate={rate}
              offline={offline}
              mayLook={mayLook}
            />
          ) : how === "room" ? (
            rooms.length === 0 ? (
              <p className="text-[15px] font-semibold text-warning">
                Nobody who may sign is in a room now. Take the money at the table.
              </p>
            ) : (
              <>
                <FormField
                  name="stay"
                  label="Room"
                  hint="Only rooms with a guest who may sign"
                  required
                >
                  <Select value={stay} onChange={(e) => setStay(e.target.value)}>
                    <option value="">Choose the room</option>
                    {rooms.map((r) => (
                      <option key={r.stay} value={r.stay}>
                        {r.room}, {r.last_name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {room ? (
                  <Note icon={<CircleCheck />} className="bg-tint">
                    Ask the guest for the last name: <strong>{room.last_name}</strong>
                  </Note>
                ) : null}
              </>
            )
          ) : (
            <Note icon={<Clock />}>
              The bill stays open. Add more to it later, or take the money when the guests leave.
            </Note>
          )}
          <SubmitButton
            variant="accent"
            className="min-h-13 w-full"
            disabled={
              total === 0 ||
              (how === "open" && Boolean(order) && fresh.length === 0) ||
              (how === "room" && !room)
            }
          >
            {how === "room" ? <BedDouble aria-hidden="true" /> : null}
            {how === "pay" ? <Banknote aria-hidden="true" /> : null}
            {how === "pay"
              ? "Take the money"
              : how === "room"
                ? `Put ${money(total, currency)} on ${room ? `room ${room.room}` : "a room"}`
                : "Keep the bill open"}
          </SubmitButton>
        </div>
      </Panel>
    </ActionForm>
  );
}

function BillRow({
  line,
  currency,
  fresh = false,
  children,
}: {
  line: OrderLine;
  currency: Currency;
  fresh?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex min-h-14 items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">{line.name}</span>
        <span className="block text-sm text-ink-soft tabular-nums">
          {line.count} at {money(line.price_minor, currency)}
          {fresh ? ", new" : ""}
        </span>
      </span>
      <span className="font-semibold tabular-nums">
        {money(line.price_minor * line.count, currency)}
      </span>
      {children}
    </li>
  );
}

/** What is left of a bill of which a part was paid. */
export function RestForm({
  action,
  order,
  ...fields
}: { action: FormAction; order: string } & React.ComponentProps<typeof PayFields>) {
  const [id] = useState(() => crypto.randomUUID());
  return (
    <ActionForm action={action} aria-label="Take the rest" resetOnSuccess={false} className="gap-5">
      <input type="hidden" name="id" value={order} />
      <input type="hidden" name="payment" value={id} />
      <PayFields {...fields} />
      <SubmitButton variant="accent" className="min-h-13 w-full">
        <Banknote aria-hidden="true" />
        Take the money
      </SubmitButton>
    </ActionForm>
  );
}

/** With what and how much; the whole bill unless somebody pays a part. */
export function PayFields({
  due,
  currency,
  rate,
  offline = false,
  mayLook = false,
}: {
  due: number;
  currency: Currency;
  rate: number | null;
  offline?: boolean;
  /** Only the front desk and the office look into the account (HOT-06). */
  mayLook?: boolean;
}) {
  const [method, setMethod] = useState<Method>("cash");
  const [paid, setPaid] = useState<Currency>(currency);
  /** Null while nobody typed: then it follows the bill. */
  const [typed, setTyped] = useState<string | null>(null);
  const ask = toAsk(due, currency, paid, rate);
  const minor = typed === null ? ask : typedMinor(typed);
  return (
    <>
      {offline ? (
        <input type="hidden" name="method" value="cash" />
      ) : (
        <Choice
          name="method"
          label="Paid with"
          value={method}
          onChange={setMethod}
          options={(Object.keys(METHODS) as Method[]).map((m) => ({ value: m, label: METHODS[m] }))}
        />
      )}
      <Choice
        name="currency"
        label="Currency"
        value={paid}
        onChange={(c) => {
          setPaid(c);
          setTyped(null);
        }}
        options={(["USD", "LRD"] as const).map((c) => ({ value: c, label: CURRENCY_NAMES[c] }))}
      />
      {paid !== currency && !rate ? (
        <p className="text-[15px] font-semibold text-warning">
          There is no rate of the day yet. The Manager sets it on the page Bills.
        </p>
      ) : (
        <FormField
          name="amount"
          label={`Amount in ${CURRENCY_NAMES[paid]}`}
          hint={
            minor !== null && ask !== null && minor < ask
              ? `A part. ${money(ask - minor, paid)} stay open`
              : paid !== currency && rate
                ? `At ${rateWords(rate)}. Without the change you give back`
                : "Without the change you give back"
          }
          required
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={typed ?? (ask ? String(ask / 100) : "")}
            onChange={(e) => setTyped(e.target.value)}
            className="text-lg font-bold"
          />
        </FormField>
      )}
      {method === "cash" || offline ? null : (
        <FormField
          name="reference"
          label="Number in the money message"
          hint={
            mayLook
              ? "Each number works once in the whole hotel"
              : "The front desk looks for this money in the account"
          }
          required
        >
          <Input autoComplete="off" autoCapitalize="characters" maxLength={60} />
        </FormField>
      )}
      {mayLook && method !== "cash" ? (
        <Tick name="seen" label="I have seen the money in our account" />
      ) : null}
    </>
  );
}
