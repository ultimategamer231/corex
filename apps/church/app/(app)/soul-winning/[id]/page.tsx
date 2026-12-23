import { formatPhone, whatsappLink, whatsappNumber } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { ArrowRight, ChevronLeft, Clock, MessageCircle, Pencil, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import type * as React from "react";
import { z } from "zod";
import { FormField } from "@/components/action-form";
import { ContactFields } from "@/components/contact-fields";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Panel } from "@/components/panel";
import { PrivateNote } from "@/components/private-note";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import {
  askedFor,
  type Contact,
  howMet,
  NEXT_STEP,
  nextStage,
  nextWords,
  NOTE_KIND,
  type NoteKind,
  splitName,
  STAGE_NAME,
} from "@/lib/souls";
import { choices, soulsAccess } from "@/lib/souls-data";
import {
  addNote,
  eraseContact,
  joinContact,
  joinExisting,
  moveContact,
  removeNote,
  saveContact,
  stopContact,
} from "../actions";

export const metadata: Metadata = { title: "Soul-winning" };

/** One person: who follows them up, what happened, and what comes next. */
export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, office } = await soulsAccess();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [settings, found, history] = await Promise.all([
    getSettings(),
    supabase.rpc("contact_list", { p_id: id }).then(rows),
    selectAll((from, to) =>
      supabase
        .rpc("contact_history", { p_contact: id })
        .order("happened_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  const c = found[0] as Contact | undefined;
  if (!c) notFound();
  const options = office ? await choices(supabase, c.branch_id) : null;
  const today = todayIso(settings.timezone);
  const open = c.stage !== "joined" && c.stage !== "stopped";
  const next = nextStage(c.stage);
  const own = { contact: c.id };
  const { first, last } = splitName(c.name);
  const number = demoInstance() ? null : whatsappNumber(c.phone);
  const facts: [string, React.ReactNode][] = [
    [
      "Phone",
      c.phone ? (
        <a
          key="phone"
          href={`tel:${c.phone}`}
          className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
        >
          {formatPhone(c.phone)}
        </a>
      ) : null,
    ],
    ["Lives in", c.address],
    ["Met", c.from_service && c.met_where ? `${howMet(c)}. ${c.met_where}` : howMet(c)],
    ["Asked for", askedFor(c)],
    ["Visits", c.visits > 0 ? String(c.visits) : null],
    ["Why it stopped", c.reason],
  ];
  return (
    <>
      <Link
        href="/soul-winning"
        className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-primary"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        Soul-winning
      </Link>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold break-words md:text-3xl">{c.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[15px] text-ink-soft">
            <Badge variant={c.stage === "stopped" ? "neutral" : "brand"}>
              {c.stage === "stopped" ? "Stopped" : STAGE_NAME[c.stage]}
            </Badge>
            <span>
              {c.follower_name
                ? `Followed by ${c.follower_name}${c.team ? `, ${c.team}` : ""}`
                : c.team
                  ? `${c.team}, nobody follows up yet`
                  : "Nobody follows up yet"}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.member_id && office ? (
            <Link href={`/members/${c.member_id}`} className={buttonVariants()}>
              Open {c.member_number}
            </Link>
          ) : null}
          {c.stage === "joined" ? null : (
            <FormDialog
              trigger={
                <>
                  <Pencil aria-hidden="true" />
                  Edit
                </>
              }
              title={`Edit ${c.name}`}
              description={
                office
                  ? "Their details, and who follows them up."
                  : "The office chooses who follows somebody up."
              }
              action={saveContact}
            >
              <ContactFields
                id={c.id}
                contact={c}
                today={today}
                teams={withCurrent(options?.teams, c.department_id, c.team)}
                followers={
                  options &&
                  (c.follower && !options.followers.some((f) => f.user_id === c.follower)
                    ? options.followers.concat({
                        user_id: c.follower,
                        name: c.follower_name ?? "Somebody who left",
                        teams: null,
                      })
                    : options.followers)
                }
              />
            </FormDialog>
          )}
        </div>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="What happened">
          {open ? (
            <p className="mb-4 flex">
              <Badge variant={c.late ? "warning" : "neutral"} className="px-3 py-1.5 text-sm">
                <Clock aria-hidden="true" className="size-4" />
                {nextWords(c)}
              </Badge>
            </p>
          ) : null}
          {history.length === 0 ? (
            <p className="text-[15px] text-ink-soft">Nothing written down yet.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-border-subtle">
              {history.map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold break-words whitespace-pre-line">{n.body}</p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {[NOTE_KIND[n.kind as NoteKind], date(n.happened_on), n.by_name]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  {n.mine && open ? (
                    <ConfirmAction
                      action={removeNote}
                      fields={{ note: n.id }}
                      triggerLabel={
                        <>
                          Remove
                          <span className="sr-only">
                            {" "}
                            what was written on {date(n.happened_on)}
                          </span>
                        </>
                      }
                      triggerVariant="ghost"
                      title="Remove this?"
                      description="For something written by mistake. Where they are on the board stays."
                      confirmLabel="Remove"
                    />
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          {open ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <FormDialog
                trigger={
                  <>
                    <Pencil aria-hidden="true" />
                    Write what happened
                  </>
                }
                variant="primary"
                title={`What happened with ${first}?`}
                description="Only the office and the person who follows up can read this."
                action={addNote}
              >
                <input type="hidden" name="id" value={randomUUID()} />
                <input type="hidden" name="contact" value={c.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField name="kind" label="It was" required>
                    <Select defaultValue="">
                      <option value="">Choose</option>
                      {Object.entries(NOTE_KIND).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField name="on" label="On" required>
                    <Input type="date" defaultValue={today} max={today} />
                  </FormField>
                </div>
                <FormField name="body" label="In short" required>
                  <Textarea rows={3} maxLength={1000} />
                </FormField>
                {office ? (
                  <FormField name="done_by" label="Who did it" hint="Leave empty if it was you.">
                    <Input maxLength={120} autoComplete="off" />
                  </FormField>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField name="next" label="What comes next">
                    <Select defaultValue="">
                      <option value="">Nothing planned</option>
                      {Object.entries(NEXT_STEP).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField name="next_on" label="When">
                    <Input type="date" min={today} />
                  </FormField>
                </div>
              </FormDialog>
              {number ? (
                <a
                  href={whatsappLink(number, `Good day ${first}, `)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  <MessageCircle aria-hidden="true" />
                  WhatsApp
                </a>
              ) : null}
              {next ? (
                <ConfirmAction
                  action={moveContact}
                  fields={{ ...own, stage: next }}
                  triggerLabel={
                    <>
                      <ArrowRight aria-hidden="true" />
                      Move to {STAGE_NAME[next]}
                    </>
                  }
                  triggerSize="md"
                  title={`Move ${first} to ${STAGE_NAME[next]}?`}
                  description="Writing down a call or a visit moves them by itself. Use this for everything else."
                  confirmLabel="Move"
                  variant="primary"
                />
              ) : null}
              {c.stage === "ready" && office ? (
                <JoinDialog contact={c} first={first} last={last} today={today} />
              ) : null}
            </div>
          ) : null}
          {c.stage === "stopped" ? (
            <div className="mt-4">
              <ConfirmAction
                action={moveContact}
                fields={{ ...own, stage: history.length > 0 ? "contacted" : "new" }}
                triggerLabel="Start again"
                triggerSize="md"
                title={`Follow ${first} up again?`}
                description="They go back on the board with everything written about them."
                confirmLabel="Start again"
                variant="primary"
              />
            </div>
          ) : null}
        </Panel>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="About">
            <dl className="flex flex-col divide-y divide-border-subtle text-[15px]">
              {facts
                .filter(([, value]) => Boolean(value))
                .map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-2">
                    <dt className="shrink-0 text-ink-soft">{label}</dt>
                    <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
                  </div>
                ))}
            </dl>
          </Panel>
          {office && open ? (
            <Panel title="More">
              <div className="flex flex-wrap gap-2">
                {c.stage === "ready" ? null : (
                  <JoinDialog contact={c} first={first} last={last} today={today} />
                )}
                <FormDialog
                  trigger="Is a member already"
                  size="sm"
                  title={`Which member is ${first}?`}
                  description="Everything written here stays with them."
                  action={joinExisting}
                >
                  <input type="hidden" name="contact" value={c.id} />
                  <MemberPicker name="member" label="Member" />
                </FormDialog>
                <StopDialog own={own} first={first} />
                <ConfirmAction
                  action={eraseContact}
                  fields={own}
                  triggerLabel="Forget this person"
                  title={`Forget ${c.name}?`}
                  description="For somebody who asks for it. Their name, phone number and every note are removed for good. The service still counts one guest."
                  confirmLabel="Forget"
                />
              </div>
            </Panel>
          ) : null}
          {!office && open ? <StopDialog own={own} first={first} /> : null}
          {c.stage === "joined" ? (
            <Alert tone="success">{first} is a member now. Everything written here is kept.</Alert>
          ) : null}
          <PrivateNote>
            {office
              ? "Read by the pastor, the secretary and the person who follows up."
              : "You and the office can read this, nobody else."}
          </PrivateNote>
        </div>
      </div>
    </>
  );
}

/** A department that was closed since stays chosen until somebody picks another. */
function withCurrent(
  teams: { id: string; name: string }[] | undefined,
  id: string | null,
  name: string | null,
) {
  if (!teams) return null;
  return id && name && !teams.some((t) => t.id === id) ? teams.concat({ id, name }) : teams;
}

function StopDialog({ own, first }: { own: Record<string, string>; first: string }) {
  return (
    <ConfirmAction
      action={stopContact}
      fields={own}
      triggerLabel="Stop following up"
      title={`Stop following ${first} up?`}
      description="They leave the board. You can start again at any time."
      reasonLabel="Why"
      confirmLabel="Stop"
      variant="primary"
    />
  );
}

function JoinDialog({
  contact,
  first,
  last,
  today,
}: {
  contact: Contact;
  first: string;
  last: string;
  today: string;
}) {
  const ready = contact.stage === "ready";
  return (
    <FormDialog
      trigger={
        <>
          <UserCheck aria-hidden="true" />
          Joined the church
        </>
      }
      variant={ready ? "accent" : "secondary"}
      size={ready ? "md" : "sm"}
      title={`Make ${first} a member`}
      description="They get a member number and a card. Everything written here stays."
      action={joinContact}
      submit="Make a member"
    >
      <input type="hidden" name="contact" value={contact.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="first_name" label="First name" required>
          <Input defaultValue={first} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="last_name" label="Last name" required>
          <Input defaultValue={last} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="gender" label="Gender">
          <Select defaultValue="">
            <option value="">Not said</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </Select>
        </FormField>
        <FormField name="joined_on" label="Member since" required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
      </div>
    </FormDialog>
  );
}
