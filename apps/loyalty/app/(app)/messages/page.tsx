import { whatsappNumber } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { SendList } from "@corex/product/components/send-list";
import { percent, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { MessageCircle, MessageCircleHeart, Pencil, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { appAddress } from "@corex/product/address";
import { demoInstance } from "@/lib/demo";
import { type DueMessage, messageReason, messageText } from "@/lib/messages";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";
import { smsSender } from "@corex/product/sms";
import { logMessage, putBack, textGuest } from "./actions";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const session = await requireRoles(MANAGER);
  const { supabase, member } = session;
  const { tab, page } = await searchParams;
  const sentTab = tab === "sent";
  const settings = await getSettings();
  const options = readOptions(settings.config);
  const currency = settings.baseCurrency;
  const today = todayIso(settings.timezone);
  const sms = smsSender();
  const people = () =>
    supabase.from("guests").select("id", { count: "exact", head: true }).is("erased_at", null);
  const [due, all, agreed, address] = await Promise.all([
    supabase
      .rpc("messages_due")
      .then(rows)
      .then((r) => r as DueMessage[]),
    people(),
    people().eq("consent", true),
    appAddress(),
  ]);
  const total = all.count ?? 0;
  const yes = agreed.count ?? 0;
  return (
    <>
      <PageHeader
        title="Messages"
        description="Written for you. You check them and press send."
        actions={
          memberHas(member, OWNER) ? (
            <Link
              href="/settings?tab=messages"
              className={buttonVariants({ variant: "secondary" })}
            >
              <Pencil aria-hidden="true" />
              Change the words
            </Link>
          ) : null
        }
      />
      <TabLinks
        label="Messages"
        className="mb-6"
        tabs={[
          { href: "/messages", label: `To send (${due.length})`, active: !sentTab },
          { href: "/messages?tab=sent", label: "Sent", active: sentTab },
        ]}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
        {sentTab ? (
          <Sent session={session} page={pageFrom(page)} timezone={settings.timezone} />
        ) : (
          <SendList
            showText
            log={logMessage}
            text={sms ? textGuest : undefined}
            demo={demoInstance() !== null}
            empty={
              <EmptyState
                icon={<MessageCircleHeart />}
                title="Nobody to write to right now"
                description="Guests appear here when a reward is ready, before their birthday month, or after three weeks away."
              />
            }
            items={due.flatMap((row) => {
              const number = whatsappNumber(row.phone);
              if (!number) return [];
              return {
                key: row.guest_id,
                name: row.name,
                href: `/guests/${row.guest_id}`,
                number,
                reason: messageReason(row, currency, today),
                text: messageText(row, {
                  options,
                  orgName: settings.orgName,
                  currency,
                  today,
                  address,
                }),
                fields: {
                  guest_id: row.guest_id,
                  kind: row.kind,
                  reward_id: row.reward_id ?? "",
                },
              };
            })}
          />
        )}
        <div className="flex flex-col gap-5">
          <Panel id="how" title="How messages go out">
            <ul className="flex flex-col gap-4">
              <Way icon={<MessageCircle />} name="WhatsApp" on="In use">
                Opens WhatsApp with the text ready. Free, and you press send.
              </Way>
              <Way
                icon={<Smartphone />}
                name="SMS"
                on={sms ? (options.sms_auto ? "Every morning" : "Connected") : undefined}
              >
                {sms
                  ? options.sms_auto
                    ? "The messages on this list go out by themselves. Your provider charges for each text."
                    : "Press Send SMS, or let the owner switch on automatic texts in Settings."
                  : "Corex can connect your own SMS account, and texts go out by themselves."}
              </Way>
            </ul>
          </Panel>
          <Panel id="agreed" title="Only people who agreed">
            <p className="text-[15px] text-ink-soft">
              {yes} of {total} guests said yes{total > 0 ? ` (${percent(yes, total)})` : ""}. The
              others never appear here.
            </p>
            <p className="text-[15px] text-ink-soft">
              Nobody gets more than one message a week, and every message has a link to stop them.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Way({
  icon,
  name,
  on,
  children,
}: {
  icon: React.ReactNode;
  name: string;
  /** What to show when it is in use; "Off" without it. */
  on?: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-primary [&_svg]:size-[22px]">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {name} <Badge variant={on ? "brand" : "neutral"}>{on ?? "Off"}</Badge>
        </p>
        <p className="text-sm text-ink-soft">{children}</p>
      </div>
    </li>
  );
}

const DAY_MS = 86_400_000;

async function Sent({
  session: { supabase },
  page,
  timezone,
}: {
  session: Session;
  page: number;
  timezone: string;
}) {
  const { data, count, error } = await supabase
    .from("messages")
    .select("id, guest_id, channel, body, status, created_at, guests(name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  // A page past the end is an empty list, not a fault.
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
              <p className="font-semibold">{m.guests?.name}</p>
              <Badge variant={STATUS[m.status]?.variant ?? "neutral"}>
                {STATUS[m.status]?.label ?? m.status}
              </Badge>
              <p className="text-sm text-muted">
                {m.channel === "sms" ? "SMS" : "WhatsApp"}, {time.format(new Date(m.created_at))}
              </p>
            </div>
            <p className="text-[15px] break-words whitespace-pre-line text-ink-soft">{m.body}</p>
            {m.channel === "whatsapp" &&
            m.status !== "failed" &&
            Date.parse(m.created_at) > dayAgo ? (
              <div>
                <ConfirmAction
                  action={putBack}
                  fields={{ id: m.id }}
                  triggerLabel={
                    <>
                      Put back<span className="sr-only"> the message to {m.guests?.name}</span>
                    </>
                  }
                  title="Put this message back?"
                  description="Do this if you did not send it. The guest is on the list again."
                  confirmLabel="Put it back"
                  variant="primary"
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Pagination page={page} total={count ?? 0} hrefFor={(p) => `/messages?tab=sent&page=${p}`} />
    </div>
  );
}

const STATUS: Record<string, { label: string; variant: "brand" | "neutral" | "danger" }> = {
  sent: { label: "Sent", variant: "brand" },
  skipped: { label: "Skipped", variant: "neutral" },
  failed: { label: "Not sent", variant: "danger" },
};
