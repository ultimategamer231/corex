"use client";

import { useOffline } from "@corex/core/offline/react";
import { Camera } from "@corex/product/components/scanner";
import { Button } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PendingSync } from "@corex/ui/components/pending-sync";
import { Select } from "@corex/ui/components/select";
import { toast } from "@corex/ui/components/sonner";
import { CalendarClock, Check, ScanLine, Sprout, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { doorCounts, startService, undoCheckIn } from "@/app/(app)/door/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { Tick } from "@/components/tick";
import { codeFrom } from "@/lib/cards";
import {
  clock,
  type DoorService,
  findPeople,
  hour,
  longDay,
  minutesNow,
  type Person,
  serviceNow,
} from "@/lib/door";
import { guestSchema } from "@/lib/schemas";

export type DoorView = "in" | "guests" | "today";

type Props = {
  view: DoorView;
  branch: { id: string; name: string | null };
  services: DoorService[];
  people: Person[];
  timezone: string;
  /** A service of another day, from the office: its own date counts, not today's. */
  earlier: boolean;
  /** The code of a card that was read with the phone's own camera. */
  card?: string;
  office: boolean;
};

const text = (v: unknown) => (typeof v === "string" ? v : "");
const VIEWS = ["/door", "/door/guests", "/door/today"];

/** Re-renders every half minute, so the time and the right service stay current. */
function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const CHOSEN = "corex-church-service";

/**
 * The service the usher chose, kept while the browser tab is open: without internet every
 * page is loaded afresh, and a guest must not land in another service.
 */
function useChosenService(): [string | null, (id: string) => void] {
  const [chosen, setChosen] = useState<string | null>(() => {
    try {
      return typeof window === "undefined" ? null : sessionStorage.getItem(CHOSEN);
    } catch {
      return null; // Storage is switched off: the choice lasts for one page.
    }
  });
  return [
    chosen,
    (id) => {
      setChosen(id);
      try {
        sessionStorage.setItem(CHOSEN, id);
      } catch {
        // As above.
      }
    },
  ];
}

/** Puts all three pages on the phone, so moving between them needs no internet. */
function useKeepPages(active: boolean) {
  useEffect(() => {
    if (!active || !("serviceWorker" in navigator) || !navigator.onLine) return;
    void navigator.serviceWorker.ready.then(async () => {
      // Read to the end: an unread answer keeps its connection open.
      for (const url of VIEWS)
        await fetch(url)
          .then((r) => r.text())
          .catch(() => undefined);
    });
  }, [active]);
}

/**
 * Checking in at the door (docs/church-plan.md, C3). Everything is saved on the phone first
 * and sent from there, so a scan takes the same moment with and without internet.
 */
export function Door(props: Props) {
  const { services, timezone, earlier, branch, office } = props;
  const now = useNow();
  const [chosen, choose] = useChosenService();
  useKeepPages(!earlier);
  // The server's answer has no clock: the phone decides what today is.
  if (!now) return <div className="min-h-96" aria-busy="true" />;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
  const open = earlier ? services : services.filter((s) => s.date === today);
  const service =
    open.find((s) => s.id === chosen) ??
    (earlier ? services[0] : serviceNow(services, today, minutesNow(now, timezone)));
  const next = services.find((s) => s.date > today);
  if (!service)
    return (
      <EmptyState
        icon={<CalendarClock />}
        title="No service today"
        description={
          next
            ? `The next one is ${next.name}, tomorrow at ${hour(next.time)}.`
            : "Services that are held every week appear here by themselves."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <FormDialog
              trigger="Start a service now"
              variant="primary"
              title="Start a service now"
              description="For a service that is not in the weekly plan."
              action={startService}
              submit="Start"
            >
              <NewServiceId />
              <input type="hidden" name="branch" value={branch.id} />
              <FormField name="name" label="Name" required>
                <Input maxLength={60} defaultValue="Special service" />
              </FormField>
            </FormDialog>
            {office ? (
              <Link
                href="/attendance"
                className="inline-flex min-h-11 items-center px-3 font-semibold text-primary underline underline-offset-4"
              >
                Weekly services
              </Link>
            ) : null}
          </div>
        }
      />
    );
  return (
    <AtService
      key={service.id}
      {...props}
      service={service}
      now={now}
      choice={
        open.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="service">Service</Label>
            <Select id="service" value={service.id} onChange={(e) => choose(e.target.value)}>
              {open.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}, {hour(s.time)}
                </option>
              ))}
            </Select>
          </div>
        ) : null
      }
    />
  );
}

/** Made in the browser: the same press sent twice starts one service. */
function NewServiceId() {
  const [id] = useState(() => crypto.randomUUID());
  return <input type="hidden" name="id" value={id} />;
}

type Entry = { id: string; at: string; mine: boolean };

function AtService({
  view,
  branch,
  service,
  people,
  timezone,
  earlier,
  card,
  now,
  choice,
}: Props & { service: DoorService; now: Date; choice: React.ReactNode }) {
  const { online, items, save, syncNow, discard } = useOffline();
  // What happened on this phone since the page was loaded; null means taken back.
  const [here, setHere] = useState<ReadonlyMap<string, Entry | null>>(new Map());
  const [newGuests, setNewGuests] = useState<{ id: string; name: string; at: string }[]>([]);
  const [counts, setCounts] = useState({ members: service.members, guests: service.guests });
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const waiting = items.filter((i) => i.payload.service === service.id);
  const inside = useMemo(() => {
    const all = new Map<string, Entry>(service.present.map((p) => [p.id, p]));
    for (const i of items)
      if (i.table === "check_ins" && i.payload.service === service.id) {
        const id = text(i.payload.member);
        all.set(id, { id, at: text(i.payload.at), mine: true });
      }
    for (const [id, entry] of here)
      if (entry) all.set(id, entry);
      else all.delete(id);
    return all;
  }, [service, items, here]);
  const guests = useMemo(() => {
    const all = new Map(service.guestList.map((g) => [g.id, g]));
    for (const i of items)
      if (i.table === "guests" && i.payload.service === service.id)
        all.set(i.id, { id: i.id, name: text(i.payload.name), at: text(i.payload.at) });
    for (const g of newGuests) all.set(g.id, g);
    return [...all.values()].toSorted((a, b) => b.at.localeCompare(a.at));
  }, [service, items, newGuests]);

  // The other ushers' phones count too, when there is internet.
  useEffect(() => {
    if (!online || earlier) return;
    let current = true;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      doorCounts(branch.id).then(
        (all) => {
          const found = all[service.id];
          if (current && found) setCounts(found);
        },
        () => undefined,
      );
    }, 30_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [online, earlier, branch.id, service.id]);
  const waitingFor = (table: string) => waiting.filter((i) => i.table === table).length;
  const members = Math.max(inside.size, counts.members + waitingFor("check_ins"));
  const guestCount = Math.max(guests.length, counts.guests + waitingFor("guests"));

  async function checkIn(person: Person, method: "scan" | "name"): Promise<"in" | "already"> {
    if (inside.has(person.id)) return "already";
    const at = new Date().toISOString();
    setHere((before) => new Map(before).set(person.id, { id: person.id, at, mine: true }));
    await save("check_ins", { service: service.id, member: person.id, at, method });
    return "in";
  }

  async function undo(person: Person) {
    const item = items.find(
      (i) =>
        i.table === "check_ins" &&
        i.payload.service === service.id &&
        i.payload.member === person.id,
    );
    if (!item && !online) {
      toast.error("This was sent already. Undo it when there is internet.");
      return;
    }
    const before = inside.get(person.id);
    setHere((all) => new Map(all).set(person.id, null));
    if (item) await discard(item.id);
    if (!online) return;
    // Also when it was still waiting: it may have been on its way.
    const form = new FormData();
    form.set("service", service.id);
    form.set("member", person.id);
    const answer = await undoCheckIn({ status: "idle" }, form).catch(() => null);
    if (answer?.status === "success") {
      if (!item) setCounts((c) => ({ ...c, members: Math.max(0, c.members - 1) }));
      return;
    }
    if (before) setHere((all) => new Map(all).set(person.id, before));
    toast.error(answer?.message ?? "This could not be undone. Try again.");
  }

  async function addGuest(guest: { id: string; name: string } & Record<string, unknown>) {
    const at = new Date().toISOString();
    setNewGuests((all) => [...all, { id: guest.id, name: guest.name, at }]);
    await save("guests", { ...guest, service: service.id, at }, guest.id);
  }

  const failed = waiting.filter((i) => i.lastError);
  const records = (view === "today" ? waiting : failed).map((i) => ({
    id: i.id,
    title:
      i.table === "guests"
        ? `${text(i.payload.name)}, guest`
        : (byId.get(text(i.payload.member))?.name ?? "A member"),
    detail: clock(text(i.payload.at) || now, timezone),
    error: i.lastError,
  }));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold break-words">
            {view === "guests" ? "Welcome a guest" : service.name}
          </h1>
          <p className="text-[15px] text-ink-soft">
            {view === "guests"
              ? `Guests count in the attendance of ${service.name}.`
              : `${longDay(service.date)}, ${earlier ? hour(service.time) : clock(now, timezone)}`}
            {branch.name ? ` ${view === "guests" ? "" : "in "}${branch.name}` : ""}
          </p>
        </div>
        <p className="shrink-0 text-right" role="status">
          <span className="block font-display text-3xl leading-none font-extrabold tabular-nums">
            {members + guestCount}
          </span>
          <span className="text-sm text-ink-soft">
            in, {guestCount === 1 ? "1 guest" : `${guestCount} guests`}
          </span>
        </p>
      </header>
      {choice}
      <PendingSync
        label="Not sent yet"
        records={records}
        onRetry={() => void syncNow()}
        onDiscard={(id) => {
          const item = items.find((i) => i.id === id);
          const member = text(item?.payload.member);
          if (member) setHere((all) => new Map(all).set(member, null));
          setNewGuests((all) => all.filter((g) => g.id !== id));
          void discard(id);
        }}
      />
      {view === "in" ? (
        <CheckIn
          people={people}
          inside={inside}
          timezone={timezone}
          card={card}
          guestsHref={`/door/guests${earlier ? `?service=${service.id}` : ""}`}
          onCheckIn={checkIn}
          onUndo={undo}
        />
      ) : view === "guests" ? (
        <Guests people={people} guests={guests} timezone={timezone} onAdd={addGuest} />
      ) : (
        <WhoIsIn
          inside={inside}
          byId={byId}
          guests={guests}
          timezone={timezone}
          onUndo={(p) => void undo(p)}
        />
      )}
    </div>
  );
}

type Result = { person: Person; status: "in" | "already" };

function CheckIn({
  people,
  inside,
  timezone,
  card,
  guestsHref,
  onCheckIn,
  onUndo,
}: {
  people: Person[];
  inside: ReadonlyMap<string, Entry>;
  timezone: string;
  card?: string;
  guestsHref: string;
  onCheckIn: (person: Person, method: "scan" | "name") => Promise<"in" | "already">;
  onUndo: (person: Person) => Promise<void>;
}) {
  const [scanning, setScanning] = useState(false);
  const [last, setLast] = useState<Result | null>(null);
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const byCode = useMemo(() => new Map(people.map((p) => [p.code, p])), [people]);
  const carded = card ? byCode.get(codeFrom(card) ?? "") : undefined;
  const found = findPeople(people, search);

  // Somebody who allowed the camera before does not have to press again.
  useEffect(() => {
    let current = true;
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((p) => {
        if (current && p.state === "granted") setScanning(true);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  const check = (person: Person, method: "scan" | "name") =>
    void onCheckIn(person, method).then((status) => setLast({ person, status }));
  const entry = last ? inside.get(last.person.id) : undefined;

  return (
    <>
      {scanning ? (
        <Camera
          keepGoing
          className="aspect-[3/2]"
          start="Hold the card in the square."
          read={(value) => {
            const code = codeFrom(value);
            if (!code) return { hint: "This is not a member card." };
            const person = byCode.get(code);
            return person
              ? { code: person.id }
              : { hint: "This card is not on the list. Find the person by name." };
          }}
          onCode={(id) => {
            const person = people.find((p) => p.id === id);
            if (person) check(person, "scan");
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl bg-primary-dark px-4 text-lg font-bold text-white"
        >
          <ScanLine aria-hidden="true" className="size-10" />
          Scan the cards
        </button>
      )}
      <div role="status">
        {last && entry ? (
          <div className="flex items-center gap-4 rounded-xl border border-primary bg-tint p-4">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-white">
              <Check aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-bold break-words">
                {last.person.name} {last.status === "in" ? "is in" : "was in already"}
              </p>
              <p className="text-sm text-ink-soft">
                {last.person.departments ? `${last.person.departments}, ` : ""}checked in at{" "}
                {clock(entry.at, timezone)}
              </p>
            </div>
            {last.status === "in" ? (
              <Button
                variant="ghost"
                onClick={() => void onUndo(last.person).then(() => setLast(null))}
              >
                Undo<span className="sr-only"> for {last.person.name}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {card && !last ? (
        <section
          aria-label="Card"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
        >
          <p className="font-semibold">
            {carded ? carded.name : "This card is not on the list. Find the person by name."}
          </p>
          {carded ? (
            <Button onClick={() => check(carded, "scan")}>
              {inside.has(carded.id) ? "Is in already" : "Check in"}
            </Button>
          ) : null}
        </section>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="find">No card? Find by name</Label>
        <Input
          ref={input}
          id="find"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Start typing a name"
          autoComplete="off"
        />
      </div>
      {search.trim() ? (
        found.length === 0 ? (
          <p className="text-[15px] text-ink-soft" role="status">
            Nobody found. Is this a guest?
          </p>
        ) : (
          <ul
            aria-label="Found"
            className="divide-y divide-border-subtle rounded-xl border border-border bg-background"
          >
            {found.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{p.name}</p>
                  {p.departments ? <p className="text-sm text-ink-soft">{p.departments}</p> : null}
                </div>
                {inside.has(p.id) ? (
                  <span className="inline-flex min-h-11 shrink-0 items-center gap-1 font-semibold text-primary">
                    <Check aria-hidden="true" className="size-4" />
                    In
                  </span>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      check(p, "name");
                      setSearch("");
                      input.current?.focus();
                    }}
                  >
                    Check in<span className="sr-only"> {p.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )
      ) : null}
      <AddGuestLink href={guestsHref} />
    </>
  );
}

function AddGuestLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-lg font-bold text-accent-foreground hover:bg-accent-hover"
    >
      <UserPlus aria-hidden="true" className="size-5" />
      Add a guest
    </Link>
  );
}

function Guests({
  people,
  guests,
  timezone,
  onAdd,
}: {
  people: Person[];
  guests: { id: string; name: string; at: string }[];
  timezone: string;
  onAdd: (guest: { id: string; name: string } & Record<string, unknown>) => Promise<void>;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inviter, setInviter] = useState("");
  const [formKey, setFormKey] = useState(0);
  const exact = people.find((p) => p.name.toLowerCase() === inviter.trim().toLowerCase());
  const suggestions = exact || inviter.trim().length < 2 ? [] : findPeople(people, inviter, 4);

  return (
    <>
      <form
        method="post"
        key={formKey}
        noValidate
        aria-label="Welcome a guest"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const id = crypto.randomUUID();
          const raw = {
            ...Object.fromEntries(new FormData(e.currentTarget)),
            id,
            // Set when it is saved; here only so the same rules can check the form.
            service: id,
            at: new Date().toISOString(),
            ...(exact ? { invited_by_member: exact.id } : {}),
          };
          const parsed = guestSchema.safeParse(raw);
          if (!parsed.success) {
            setErrors(
              Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
            );
            return;
          }
          setErrors({});
          // As typed: the server applies the same rules once more.
          void onAdd({ ...raw, id, name: parsed.data.name }).then(() => {
            toast.success(`${parsed.data.name} is written down.`);
            setInviter("");
            setFormKey((n) => n + 1);
          });
        }}
      >
        <Field name="name" label="Name" required error={errors.name}>
          <Input maxLength={120} autoComplete="off" />
        </Field>
        <Field name="phone" label="Phone number" error={errors.phone}>
          <Input type="tel" inputMode="tel" autoComplete="off" />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Field name="invited_by" label="Invited by (if anyone)" error={errors.invited_by}>
            <Input
              maxLength={120}
              autoComplete="off"
              value={inviter}
              onChange={(e) => setInviter(e.target.value)}
            />
          </Field>
          {suggestions.length > 0 ? (
            <ul aria-label="Members with this name" className="flex flex-wrap gap-2">
              {suggestions.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setInviter(p.name)}
                    className="min-h-11 rounded-full border border-border-strong bg-background px-4 text-[15px] font-semibold text-primary"
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1.5 text-[15px] font-semibold">What would they like?</legend>
          <Tick name="visit" label="A call or visit from the church" />
          <Tick name="prayer" label="Prayer" />
          <Tick name="membership" label="To learn about membership" />
        </fieldset>
        <p className="flex items-start gap-2 text-sm text-ink-soft">
          <Sprout aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-primary" />
          The office sees this and follows up during the week.
        </p>
        <Button type="submit" variant="accent" size="lg">
          <Check aria-hidden="true" />
          Save the guest
        </Button>
      </form>
      {guests.length > 0 ? (
        <NameList title="Guests so far" rows={guests} timezone={timezone} />
      ) : null}
    </>
  );
}

function NameList({
  title,
  rows,
  timezone,
}: {
  title: string;
  rows: { id: string; name: string; at: string }[];
  timezone: string;
}) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-bold">
        {title} <span className="font-normal text-ink-soft">{rows.length}</span>
      </h2>
      <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-background">
        {rows.map((r) => (
          <li key={r.id} className="flex min-h-12 items-center justify-between gap-3 px-4">
            <span className="min-w-0 font-semibold break-words">{r.name}</span>
            <span className="shrink-0 text-sm text-ink-soft">{clock(r.at, timezone)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown at first; the rest after a press, so a full church does not make a slow page. */
const FIRST = 50;

function WhoIsIn({
  inside,
  byId,
  guests,
  timezone,
  onUndo,
}: {
  inside: ReadonlyMap<string, Entry>;
  byId: ReadonlyMap<string, Person>;
  guests: { id: string; name: string; at: string }[];
  timezone: string;
  onUndo: (person: Person) => void;
}) {
  const [all, setAll] = useState(false);
  const list = [...inside.values()].toSorted((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      {list.length === 0 && guests.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="Nobody is in yet"
          description="People appear here as they are checked in."
        />
      ) : null}
      {list.length > 0 ? (
        <section>
          <h2 className="mb-2 text-lg font-bold">
            Members <span className="font-normal text-ink-soft">{list.length}</span>
          </h2>
          <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-background">
            {(all ? list : list.slice(0, FIRST)).map((e) => {
              const person = byId.get(e.id);
              return (
                <li key={e.id} className="flex min-h-14 items-center justify-between gap-3 px-4">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{person?.name ?? "Another member"}</p>
                    <p className="text-sm text-ink-soft">{clock(e.at, timezone)}</p>
                  </div>
                  {person && e.mine ? (
                    <Button variant="ghost" size="sm" onClick={() => onUndo(person)}>
                      Undo<span className="sr-only"> for {person.name}</span>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!all && list.length > FIRST ? (
            <Button variant="secondary" className="mt-3" onClick={() => setAll(true)}>
              Show all {list.length}
            </Button>
          ) : null}
        </section>
      ) : null}
      {guests.length > 0 ? <NameList title="Guests" rows={guests} timezone={timezone} /> : null}
    </>
  );
}
