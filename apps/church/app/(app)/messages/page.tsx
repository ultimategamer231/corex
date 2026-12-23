import { whatsappNumber } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { SendList } from "@corex/product/components/send-list";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { smsSender } from "@corex/product/sms";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { BellOff, MessageCircle, MessageCircleHeart, Pencil, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import type * as React from "react";
import { z } from "zod";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import { BroadcastDialog, BroadcastFields, TextDialog } from "@/components/message-forms";
import { Panel } from "@/components/panel";
import { type Branches, getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import {
  DAILY,
  type DueRow,
  isListKind,
  isTextKind,
  KIND,
  LIST_LABEL,
  listHref,
  type ListKind,
  messageFor,
  peopleOn,
  reasonFor,
} from "@/lib/messages";
import {
  dueQuery,
  messageAccess,
  messageLists,
  type MessageTextRow,
  PER_PRESS,
  wordingFor,
} from "@/lib/messages-data";
import { getSettings } from "@/lib/org";
import type { ChurchDb } from "@/lib/supabase";
import {
  closeBroadcast,
  logMessage,
  putBack,
  saveBroadcast,
  stopPerson,
  textAll,
  textPerson,
} from "./actions";

export const metadata: Metadata = { title: "Messages" };
/** "Send all by SMS" may take most of a minute. */
export const maxDuration = 60;

/** Invitations get a tab this many days before the event. */
const SOON = 21;

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; ref?: string; page?: string }>;
}) {
  const { supabase, office, pledges } = await messageAccess();
  if (!office && !pledges) redirect("/");
  const [params, settings, branches, lists, texts] = await Promise.all([
    searchParams,
    getSettings(),
    getBranches(),
    messageLists(),
    supabase
      .from("message_texts")
      .select("kind, body, active")
      .then(rows)
      .then((r) => r as MessageTextRow[]),
  ]);
  const today = todayIso(settings.timezone);
  const page = pageFrom(params.page);
  const sent = params.list === "sent";
  const wanted = isListKind(params.list) ? params.list : null;
  const allowed = wanted && (wanted === "pledge" ? pledges : office) ? wanted : null;
  const kind: ListKind =
    allowed ?? (office ? (DAILY.find((k) => peopleOn(lists, k) > 0) ?? "away") : "pledge");
  const ref =
    kind === "event" || kind === "broadcast" || kind === "pledge"
      ? (z.uuid().safeParse(params.ref).data ?? null)
      : null;
  if ((kind === "event" || kind === "broadcast") && !ref) redirect("/messages");
  const wording = await wordingFor(supabase, kind, ref);
  if (!wording) redirect("/messages");
  const text = (k: string) => texts.find((t) => t.kind === k);

  const soon = new Date(Date.parse(today) + SOON * 86_400_000).toISOString().slice(0, 10);
  const more = lists.filter(
    (l) =>
      l.ref_id &&
      l.ref_id !== ref &&
      (l.kind === "broadcast" || (l.kind === "event" && (l.on_date ?? "") <= soon)),
  );
  const tabs = [
    ...(office
      ? DAILY.map((k) => ({
          href: listHref(k),
          label: `${KIND[k].label} (${peopleOn(lists, k)})`,
          active: !sent && kind === k,
        }))
      : []),
    ...(ref && kind !== "pledge"
      ? [
          {
            href: listHref(kind, ref),
            label: `${wording.name ?? ""} (${peopleOn(lists, kind, ref)})`,
            active: !sent,
          },
        ]
      : []),
    ...more.map((l) => ({
      href: listHref(l.kind as ListKind, l.ref_id),
      label: `${l.name ?? ""} (${l.people})`,
      active: false,
    })),
    ...(pledges && (!office || kind === "pledge")
      ? [
          {
            href: listHref("pledge", ref),
            label: KIND.pledge.label,
            active: !sent && kind === "pledge",
          },
        ]
      : []),
    { href: "/messages?list=sent", label: "Sent", active: sent },
  ];
  return (
    <>
      <PageHeader
        title="Messages"
        description="Written for you. You check them and press send."
        actions={office ? <WriteDialog supabase={supabase} branches={branches} /> : null}
      />
      <TabLinks label="Messages" className="mb-6" tabs={tabs} />
      {sent ? (
        <Sent supabase={supabase} branches={branches} page={page} timezone={settings.timezone} />
      ) : (
        <List
          supabase={supabase}
          kind={kind}
          listRef={ref}
          wording={wording}
          own={isTextKind(kind) ? text(kind) : undefined}
          branch={branches.current?.id}
          page={page}
          today={today}
          office={office}
          prepared={
            office ? (
              <Panel title="Prepared for you">
                <ul className="flex flex-col divide-y divide-border-subtle">
                  {DAILY.map((k) => {
                    const on = text(k)?.active ?? true;
                    return (
                      <li key={k} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="flex flex-wrap items-center gap-2 font-semibold">
                            {KIND[k].label}
                            <Badge variant={on ? "brand" : "neutral"}>{on ? "On" : "Off"}</Badge>
                          </p>
                          <p className="text-sm text-ink-soft">{KIND[k].when}</p>
                        </div>
                        <TextDialog
                          kind={k}
                          body={text(k)?.body ?? null}
                          active={on}
                          trigger={
                            <>
                              Change<span className="sr-only"> {KIND[k].label}</span>
                            </>
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            ) : null
          }
        />
      )}
      {office ? <Quiet supabase={supabase} branch={branches.current?.id} /> : null}
    </>
  );
}

async function WriteDialog({ supabase, branches }: { supabase: ChurchDb; branches: Branches }) {
  const query = supabase
    .from("departments")
    .select("id, name, branch_id")
    .eq("active", true)
    .order("name")
    .order("id");
  const found = rows(await (branches.current ? query.eq("branch_id", branches.current.id) : query));
  // With every branch in view, two of them can have a choir.
  const departments = found.map((d) => ({
    id: d.id,
    name:
      branches.several && !branches.current
        ? `${d.name}, ${branches.all.find((b) => b.id === d.branch_id)?.name ?? ""}`
        : d.name,
  }));
  return (
    <FormDialog
      trigger={
        <>
          <Pencil aria-hidden="true" />
          Write a message
        </>
      }
      variant="accent"
      title="Write a message"
      description="Corex makes the list. Nobody who asked for no messages is on it."
      action={saveBroadcast}
      submit="Make the list"
    >
      <BroadcastFields id={randomUUID()} departments={departments} />
      <BranchField branches={branches} />
    </FormDialog>
  );
}

async function List({
  supabase,
  kind,
  listRef,
  wording,
  own,
  branch,
  page,
  today,
  office,
  prepared,
}: {
  supabase: ChurchDb;
  kind: ListKind;
  listRef: string | null;
  wording: NonNullable<Awaited<ReturnType<typeof wordingFor>>>;
  own: MessageTextRow | undefined;
  branch: string | undefined;
  page: number;
  today: string;
  office: boolean;
  prepared: React.ReactNode;
}) {
  const found = await dueQuery(supabase, kind, listRef, branch).range(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE - 1,
  );
  // A page past the end is an empty list, not a fault.
  if (found.error && found.error.code !== "PGRST103") throw new Error(found.error.message);
  const due = (found.data ?? []) as DueRow[];
  const total = found.count ?? 0;
  const off = own?.active === false;
  const sms = smsSender() !== null;
  const demo = demoInstance() !== null;
  const example = due[0] ?? {
    person: "member",
    person_id: "",
    branch_id: "",
    ref_id: null,
    name: "Martha Gaye",
    phone: "",
    on_date: today,
    label: wording.name ?? "Building fund",
    left_minor: 5000,
    currency: "USD" as const,
    stop_token: "",
  };
  const href = (p: number) => `${listHref(kind, listRef)}${p > 1 ? `&page=${p}` : ""}`;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel
        title={
          total === 0
            ? "Nobody to write to right now"
            : `${total.toLocaleString("en-US")} ${total === 1 ? "person" : "people"} to write to`
        }
        actions={
          sms && total > 0 ? (
            <ConfirmAction
              action={textAll}
              fields={{ kind, ref: listRef ?? "" }}
              triggerLabel={
                <>
                  <Smartphone aria-hidden="true" />
                  Send all by SMS
                </>
              }
              title={`Send ${Math.min(total, PER_PRESS)} text messages?`}
              description={`Your provider charges for each one.${
                total > PER_PRESS ? ` Press again for the next ${PER_PRESS}.` : ""
              }`}
              confirmLabel="Send"
              variant="primary"
            />
          ) : null
        }
      >
        <SendList
          log={logMessage}
          text={sms ? textPerson : undefined}
          stop={stopPerson}
          demo={demo}
          empty={
            <EmptyState
              icon={<MessageCircleHeart />}
              title={off ? "This list is switched off" : "Everybody is done"}
              description={off ? "Switch it on under Prepared for you." : EMPTY[kind]}
            />
          }
          items={due.flatMap((row) => {
            const number = whatsappNumber(row.phone);
            if (!number) return [];
            return {
              key: `${row.person_id} ${row.ref_id ?? ""}`,
              name: row.name,
              href: office && row.person === "member" ? `/members/${row.person_id}` : undefined,
              number,
              reason: reasonFor(kind, row, today),
              text: messageFor(row, wording),
              fields: { kind, ref: row.ref_id ?? "", person: row.person_id },
            };
          })}
        />
        <Pagination page={page} total={total} hrefFor={href} className="mt-4" />
        {total > 0 ? (
          <p className="mt-3 text-sm text-ink-soft">
            WhatsApp opens with the message ready. You press send there.
          </p>
        ) : null}
      </Panel>
      <div className="flex min-w-0 flex-col gap-5">
        <Panel
          title="The message"
          actions={
            isTextKind(kind) ? (
              <TextDialog
                kind={kind}
                body={own?.body ?? null}
                active={!off}
                trigger={
                  <>
                    <Pencil aria-hidden="true" />
                    Edit
                  </>
                }
              />
            ) : (
              <BroadcastDialog id={listRef ?? ""} name={wording.name ?? ""} body={wording.text} />
            )
          }
        >
          <p className="rounded-xl bg-surface-muted px-4 py-3 text-[15px] break-words whitespace-pre-line">
            {messageFor(example, wording)}
          </p>
          {due.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">An example, with a name filled in.</p>
          ) : null}
          {kind === "broadcast" ? (
            <div className="mt-4">
              <ConfirmAction
                action={closeBroadcast}
                fields={{ id: listRef ?? "" }}
                triggerLabel="Close this list"
                title={`Close ${wording.name ?? "this list"}?`}
                description="Nobody else gets this message. What was sent stays under Sent."
                confirmLabel="Close it"
              />
            </div>
          ) : null}
        </Panel>
        {prepared}
        {sms ? null : (
          <Panel title="Text messages (SMS)">
            <p className="text-[15px] text-ink-soft">
              Off. Corex can connect your church&apos;s own SMS account, then a whole list goes out
              with one press.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}

const EMPTY: Record<ListKind, string> = {
  away: "Members appear here after six weeks away without an excuse.",
  birthday: "Members appear here on their birthday, and for two days after it.",
  guest: "Guests with a phone number appear here the day after their first visit.",
  event: "Everybody with a phone number answered or was invited.",
  pledge: "Members with something left to give appear here, at most every four weeks.",
  broadcast: "Everybody with a phone number got this message.",
};

async function Quiet({ supabase, branch }: { supabase: ChurchDb; branch: string | undefined }) {
  const n = rows(await supabase.rpc("no_message_count", { p_branch: branch }));
  if (n === 0) return null;
  return (
    <p className="mt-5 flex items-center gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
      <BellOff aria-hidden="true" className="size-5 shrink-0" />
      {n} {n === 1 ? "member" : "members"} asked for no messages. They are left out of every list.
    </p>
  );
}

const DAY_MS = 86_400_000;

async function Sent({
  supabase,
  branches,
  page,
  timezone,
}: {
  supabase: ChurchDb;
  branches: Branches;
  page: number;
  timezone: string;
}) {
  const query = supabase
    .rpc("message_log", {}, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const { data, count, error } = await (branches.current
    ? query.eq("branch_id", branches.current.id)
    : query);
  if (error && error.code !== "PGRST103") throw new Error(error.message);
  const messages = data ?? [];
  if (messages.length === 0) {
    return (
      <EmptyState
        icon={<MessageCircle />}
        title="Nothing sent yet"
        description="Messages you send or skip are listed here."
      />
    );
  }
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const dayAgo = new Date().getTime() - DAY_MS;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background">
        {messages.map((m) => (
          <li key={m.id} className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-semibold">{m.name}</p>
              <Badge variant={STATUS[m.status]?.variant ?? "neutral"}>
                {STATUS[m.status]?.label ?? m.status}
              </Badge>
              <p className="text-sm text-muted">
                {[
                  isListKind(m.kind) ? LIST_LABEL[m.kind] : m.kind,
                  m.channel === "sms" ? "SMS" : "WhatsApp",
                  time.format(new Date(m.created_at)),
                  m.sent_by,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <p className="text-[15px] break-words whitespace-pre-line text-ink-soft">{m.body}</p>
            {m.channel === "whatsapp" && Date.parse(m.created_at) > dayAgo ? (
              <div>
                <ConfirmAction
                  action={putBack}
                  fields={{ id: m.id }}
                  triggerLabel={
                    <>
                      Put back<span className="sr-only"> the message to {m.name}</span>
                    </>
                  }
                  title="Put this message back?"
                  description="Do this if you did not send it. They are on the list again."
                  confirmLabel="Put it back"
                  variant="primary"
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Pagination
        page={page}
        total={count ?? 0}
        hrefFor={(p) => `/messages?list=sent${p > 1 ? `&page=${p}` : ""}`}
      />
    </div>
  );
}

const STATUS: Record<string, { label: string; variant: "brand" | "neutral" | "danger" }> = {
  sent: { label: "Sent", variant: "brand" },
  skipped: { label: "Skipped", variant: "neutral" },
  failed: { label: "Not sent", variant: "danger" },
};
