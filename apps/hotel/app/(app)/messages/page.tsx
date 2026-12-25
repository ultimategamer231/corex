import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { ChevronRight, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { Back } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { MessagePanel } from "@/components/message-panel";
import { Cell, Head, HotelTable, WIDE } from "@/components/table";
import { Tick } from "@/components/tick";
import { must } from "@/lib/action";
import { demoInstance } from "@/lib/demo";
import { momentWords } from "@/lib/events";
import { isListKind, KIND, KINDS, type MessageKind } from "@/lib/messages";
import {
  getChannels,
  getMessageList,
  getMessageTexts,
  getRoomNumbers,
  keyOfMessage,
  writeMessages,
} from "@/lib/messages-data";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";
import { putBack, saveText } from "./actions";

export const metadata: Metadata = { title: "Messages" };

const SHOWN = 100;

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; m?: string }>;
}) {
  const session = await requireRoles(DESK);
  const channels = await getChannels();
  if (!channels.any) notFound();
  must(await session.supabase.rpc("catch_up"));
  const [{ tab, m }, list] = await Promise.all([searchParams, getMessageList()]);
  const open = tab === "sent" || tab === "texts" ? tab : "list";
  const chosen = open === "list" && list.some((x) => keyOfMessage(x) === m) ? m : undefined;
  return (
    <>
      <div className={cn(chosen && "max-lg:hidden")}>
        <PageHeader
          title="Messages"
          description={
            channels.whatsapp
              ? "The system writes them. You read them and press send in WhatsApp"
              : "The system writes them. You read them and press send"
          }
        />
        {channels.smsWaits ? (
          <Alert tone="info" className="mb-6">
            SMS is on, and no SMS account is connected yet. Ask Corex to connect the account of your
            hotel.
          </Alert>
        ) : null}
        <TabLinks
          label="Messages"
          className="mb-6"
          tabs={[
            {
              href: "/messages",
              label: `To send, ${list.length.toLocaleString("en-US")}`,
              active: open === "list",
            },
            { href: "/messages?tab=sent", label: "Sent", active: open === "sent" },
            { href: "/messages?tab=texts", label: "Texts", active: open === "texts" },
          ]}
        />
      </div>
      {open === "sent" ? (
        <Sent session={session} />
      ) : open === "texts" ? (
        <Texts office={memberHas(session.member, OFFICE)} />
      ) : (
        <ToSend list={list} chosen={chosen} />
      )}
    </>
  );
}

async function ToSend({
  list,
  chosen,
}: {
  list: Awaited<ReturnType<typeof getMessageList>>;
  chosen: string | undefined;
}) {
  // The most urgent hundred; the next ones move up as soon as these are sent.
  const shown = list.slice(0, SHOWN);
  const late = list.find((x) => keyOfMessage(x) === chosen);
  if (late && !shown.includes(late)) shown.push(late);
  const [messages, channels, rooms] = await Promise.all([
    writeMessages(shown),
    getChannels(),
    getRoomNumbers(),
  ]);
  const message = messages.find((x) => keyOfMessage(x) === chosen) ?? messages[0];
  if (!message)
    return (
      <EmptyState
        icon={<MessageCircle />}
        title="Nobody waits for a message"
        description="Guests who agreed to messages come here by themselves: the day before they arrive, when a deposit is missing, and after they leave."
      />
    );
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className={cn("flex min-w-0 flex-col gap-3", chosen && "max-lg:hidden")}>
        <ul className="divide-y divide-border-strong/40 overflow-hidden rounded-xl border border-border-strong/40 bg-background">
          {messages.map((x) => {
            const key = keyOfMessage(x);
            const active = x === message;
            return (
              <li key={key}>
                <Link
                  href={`/messages?m=${key}`}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "flex min-h-16 items-center gap-3 px-4 py-3 focus-visible:-outline-offset-2",
                    active ? "lg:bg-tint" : "hover:bg-surface",
                  )}
                >
                  <Initials name={x.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold wrap-anywhere">{x.name}</span>
                    <span className="block text-sm text-ink-soft">{x.about}</span>
                    <Badge
                      variant={KIND[x.kind].urgent ? "warning" : "info"}
                      className="mt-1 sm:hidden"
                    >
                      {KIND[x.kind].badge}
                    </Badge>
                  </span>
                  <Badge
                    variant={KIND[x.kind].urgent ? "warning" : "info"}
                    className="max-sm:hidden"
                  >
                    {KIND[x.kind].badge}
                  </Badge>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
                </Link>
              </li>
            );
          })}
        </ul>
        {list.length > messages.length ? (
          <p className="text-[15px] text-ink-soft">
            {messages.length} of {list.length.toLocaleString("en-US")}. The next ones come when
            these are sent.
          </p>
        ) : null}
      </div>
      <div className={cn("flex min-w-0 flex-col", !chosen && "max-lg:hidden")}>
        <div className="lg:hidden">
          <Back href="/messages">All messages</Back>
        </div>
        <section
          aria-labelledby="message-to"
          className="rounded-xl border border-border bg-background p-5"
        >
          <h2 id="message-to" className="text-xl font-bold wrap-anywhere">
            <Link
              href={message.href}
              className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
            >
              {message.name}
            </Link>
          </h2>
          <p className="mb-4 text-[15px] text-ink-soft">
            {formatPhone(message.phone)}, agreed to messages
          </p>
          {message.number ? (
            <MessagePanel
              key={keyOfMessage(message)}
              message={{
                kind: message.kind,
                ref: message.ref,
                name: message.name,
                guest: message.guest,
                number: message.number,
                text: message.text,
              }}
              channels={{ whatsapp: channels.whatsapp, sms: channels.sms }}
              rooms={rooms}
              demo={demoInstance() !== null}
            />
          ) : (
            <Alert tone="warning">This phone number cannot be used. Correct it on the guest.</Alert>
          )}
        </section>
      </div>
    </div>
  );
}

const DONE = { sent: "Sent", skipped: "Skipped", failed: "Not accepted" } as const;

async function Sent({ session: { supabase } }: { session: Session }) {
  const [list, nameOf, { timezone }, today] = await Promise.all([
    supabase
      .from("messages")
      .select("*, guests (name), companies (name)")
      .order("sent_at", { ascending: false })
      .order("id")
      .limit(SHOWN)
      .then(rows),
    staffNames(supabase),
    getSettings(),
    getToday(),
  ]);
  if (list.length === 0)
    return (
      <EmptyState
        icon={<MessageCircle />}
        title="Nothing sent yet"
        description="Every message is written down here, with the words, the time and who sent it."
      />
    );
  // The database decides; this only hides the button where it would refuse.
  const dayAgo = new Date(Date.parse(`${today}T00:00:00Z`)).toISOString();
  return (
    <div className="flex flex-col gap-3">
      <HotelTable label="Sent messages">
        <Head
          columns={[
            "To",
            "Message",
            { label: "When", wide: true },
            { label: "By", wide: true },
            { label: "Actions", hidden: true },
          ]}
        />
        <tbody>
          {list.map((m) => {
            const kind = m.kind as MessageKind;
            const status = m.status as keyof typeof DONE;
            const when = momentWords(m.sent_at, timezone, today);
            return (
              <tr key={m.id}>
                <Cell className="align-top font-semibold">
                  {m.guests?.name ?? m.companies?.name}
                  <span className="block text-sm font-normal text-ink-soft md:hidden">
                    {when}, {nameOf(m.sent_by)}
                  </span>
                </Cell>
                <Cell className="align-top">
                  <span className="flex flex-wrap items-center gap-2">
                    {KIND[kind].label}
                    {status === "sent" ? null : (
                      <Badge variant={status === "failed" ? "danger" : "neutral"}>
                        {DONE[status]}
                      </Badge>
                    )}
                    {m.channel === "sms" ? <Badge variant="neutral">SMS</Badge> : null}
                  </span>
                  {status === "skipped" ? null : (
                    <details className="mt-1 max-w-prose text-sm text-ink-soft">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-primary">
                        Read it
                      </summary>
                      <p className="wrap-anywhere whitespace-pre-line">{m.body}</p>
                    </details>
                  )}
                </Cell>
                <Cell className={cn("align-top whitespace-nowrap", WIDE)}>{when}</Cell>
                <Cell className={cn("align-top", WIDE)}>{nameOf(m.sent_by)}</Cell>
                <Cell className="text-right align-top">
                  {!m.by_hand &&
                  m.sent_at >= dayAgo &&
                  (m.status === "skipped" || (m.status === "sent" && m.channel === "whatsapp")) ? (
                    <ConfirmAction
                      action={putBack}
                      fields={{ id: m.id }}
                      triggerVariant="ghost"
                      triggerLabel={
                        <>
                          Put back<span className="sr-only"> {m.guests?.name}</span>
                        </>
                      }
                      title="Put it back on the list?"
                      description="When it was not sent after all. It leaves this list."
                      confirmLabel="Put it back"
                      variant="primary"
                    />
                  ) : null}
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </HotelTable>
      {list.length === SHOWN ? (
        <p className="text-[15px] text-ink-soft">The last {SHOWN} messages.</p>
      ) : null}
    </div>
  );
}

async function Texts({ office }: { office: boolean }) {
  const own = await getMessageTexts();
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <p className="text-[15px] text-ink-soft">
        {office
          ? "Change the words to how your hotel speaks. The system fills in what stands in [brackets]."
          : "The Manager and the Owner can change these texts."}
      </p>
      <ul className="flex flex-col gap-3">
        {KINDS.map((kind) => {
          const { label, when, text, words } = KIND[kind];
          const mine = own.get(kind);
          const body = mine?.body ?? text;
          const active = mine?.active ?? true;
          return (
            <li key={kind} className="rounded-xl border border-border-strong/40 bg-background p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
                    {label}
                    {active ? null : <Badge variant="neutral">Off</Badge>}
                    {mine?.body ? <Badge variant="brand">Your words</Badge> : null}
                  </h2>
                  <p className="text-[15px] text-ink-soft">{when}</p>
                </div>
                {office ? (
                  <FormDialog
                    size="sm"
                    trigger={
                      <>
                        Change<span className="sr-only"> {label}</span>
                      </>
                    }
                    title={label}
                    description={when}
                    action={saveText}
                  >
                    <input type="hidden" name="kind" value={kind} />
                    <FormField
                      name="body"
                      label="Message"
                      hint={`Can be filled in: ${words.map((w) => `[${w}]`).join(" ")}`}
                      required
                    >
                      <Textarea rows={9} maxLength={600} defaultValue={body} />
                    </FormField>
                    {isListKind(kind) ? (
                      <Tick
                        name="active"
                        label="Put guests on the list for this message"
                        defaultChecked={active}
                      />
                    ) : (
                      <input type="hidden" name="active" value="on" />
                    )}
                  </FormDialog>
                ) : null}
              </div>
              <p className="mt-3 rounded-lg bg-surface-muted p-4 text-[15px] wrap-anywhere whitespace-pre-line text-ink-soft">
                {body}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
