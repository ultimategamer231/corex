import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, MessageCircle, Pencil } from "lucide-react";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import {
  addPart,
  answerEvent,
  cancelEvent,
  removePart,
  saveEvent,
  setEventPerson,
} from "@/app/(app)/events/actions";
import { FormField } from "@/components/action-form";
import { EventFields } from "@/components/event-fields";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Panel } from "@/components/panel";
import { readPassage } from "@/lib/bible";
import { hour, longDay } from "@/lib/door";
import { type EventRow, noAnswer } from "@/lib/events";
import type { ChurchDb } from "@/lib/supabase";

/** One event: who will come, who serves, and the invitation. */
export async function EventPanel({
  event: e,
  supabase,
  today,
  departments,
  branch,
  answer,
  page: wantedPage,
}: {
  event: EventRow;
  supabase: ChurchDb;
  today: string;
  departments: { id: string; name: string }[];
  branch: string | undefined;
  answer: "yes" | "no";
  page: string | undefined;
}) {
  const page = pageFrom(wantedPage);
  const chosen = e.audience === "people";
  const people = supabase.rpc("event_people_list", { p_event: e.id }, { count: "exact" });
  const [parts, found] = await Promise.all([
    supabase.rpc("event_part_list", { p_event: e.id }).then(rows),
    (chosen ? people : people.eq("answer", answer))
      .order("name")
      .order("member_id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
  ]);
  // A page past the end is an empty list, not a fault.
  if (found.error && found.error.code !== "PGRST103") throw new Error(found.error.message);
  const names = found.data ?? [];
  const coming = e.event_date >= today && !e.cancelled;
  const waiting = noAnswer(e);
  const own = { event: e.id };
  const numbers = [
    ["Will come", e.coming],
    ["Cannot come", e.not_coming],
    ["No answer yet", waiting],
  ] as const;
  const link = (value: "yes" | "no", p = 1) => {
    const query = [value === "no" ? "answer=no" : "", p > 1 ? `page=${p}` : ""].filter(Boolean);
    return `/events/${e.id}${query.length ? `?${query.join("&")}` : ""}`;
  };
  const withCurrent =
    e.department_id && !departments.some((d) => d.id === e.department_id)
      ? departments.concat({ id: e.department_id, name: e.department ?? "" })
      : departments;
  return (
    <>
      {/* On a phone the title above the list is not there. */}
      <h1 className="sr-only lg:hidden">Event</h1>
      <Link
        href="/events"
        className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-primary lg:hidden"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        Events
      </Link>
      <div className="flex flex-col gap-5">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <h2 className="text-xl font-bold break-words">{e.name}</h2>
              <p className="mt-1 text-[15px] text-ink-soft">
                {[
                  `${longDay(e.event_date)}, ${hour(e.starts_at)}`,
                  e.place,
                  branch,
                  e.department ? `for ${e.department}` : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {e.cancelled ? (
              <Badge variant="danger">Cancelled</Badge>
            ) : (
              <FormDialog
                trigger={
                  <>
                    <Pencil aria-hidden="true" />
                    Edit
                  </>
                }
                size="sm"
                title={`Edit ${e.name}`}
                description="Answers stay when the day or hour changes. Tell the people who answered."
                action={saveEvent}
              >
                <EventFields id={e.id} event={e} today={today} departments={withCurrent} />
              </FormDialog>
            )}
          </div>
          {e.note ? <p className="mt-3 text-[15px] whitespace-pre-line">{e.note}</p> : null}
          <dl className="mt-3 flex flex-col divide-y divide-border-subtle">
            {numbers.map(([label, n]) => (
              <div key={label} className="flex items-center justify-between gap-3 py-2.5">
                <dt>{label}</dt>
                <dd className="font-bold">{n.toLocaleString("en-US")}</dd>
              </div>
            ))}
            {e.reading ? (
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt>Reading</dt>
                <dd className="text-right font-bold">
                  {readPassage(e.reading) ? (
                    <Link
                      href={`/bible?at=${encodeURIComponent(e.reading)}`}
                      className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
                    >
                      {e.reading}
                    </Link>
                  ) : (
                    e.reading
                  )}
                </dd>
              </div>
            ) : null}
          </dl>
          {coming ? (
            <div className="mt-4 flex flex-col gap-2">
              {waiting > 0 ? (
                <Link
                  href={`/messages?list=event&ref=${e.id}`}
                  className={cn(buttonVariants(), "w-full")}
                >
                  <MessageCircle aria-hidden="true" />
                  Invite by WhatsApp
                </Link>
              ) : null}
              <FormDialog
                trigger="Write down an answer"
                title="Write down an answer"
                description="For somebody who told you, or answered on WhatsApp."
                action={answerEvent}
                submit="Save and next"
                keepOpen
              >
                <input type="hidden" name="event" value={e.id} />
                <MemberPicker name="member" label="Member" />
                <FormField name="answer" label="Answer" required>
                  <Select defaultValue="yes">
                    <option value="yes">Will come</option>
                    <option value="no">Cannot come</option>
                    <option value="none">Does not know yet</option>
                  </Select>
                </FormField>
              </FormDialog>
            </div>
          ) : null}
        </Card>
        <Panel
          title="Who is serving"
          actions={
            coming ? (
              <FormDialog
                trigger="Add"
                size="sm"
                title="Who is serving?"
                description="A member, or somebody who visits: then write the name."
                action={addPart}
              >
                <input type="hidden" name="id" value={randomUUID()} />
                <input type="hidden" name="event" value={e.id} />
                <FormField name="part" label="What they do" hint="For example Preaching" required>
                  <Input maxLength={80} autoComplete="off" />
                </FormField>
                <MemberPicker name="member" label="Member" />
                <FormField name="name" label="Or somebody else">
                  <Input maxLength={120} autoComplete="off" />
                </FormField>
              </FormDialog>
            ) : null
          }
        >
          {parts.length === 0 ? (
            <p className="text-[15px] text-ink-soft">Nobody yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {parts.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <Initials name={p.name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{p.name}</p>
                    <p className="text-sm text-ink-soft">{p.part}</p>
                  </div>
                  {coming ? (
                    <ConfirmAction
                      action={removePart}
                      fields={{ part: p.id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only"> {p.name}</span>
                        </>
                      }
                      triggerVariant="ghost"
                      title={`Take ${p.name} off the list?`}
                      description={`They no longer serve at ${e.name}.`}
                      confirmLabel="Take off"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel
          title={chosen ? "Who is asked" : "Who answered"}
          actions={
            chosen && coming ? (
              <FormDialog
                trigger="Add people"
                size="sm"
                title="Who is it for?"
                description="Only the people on this list are asked."
                action={setEventPerson}
                submit="Save and next"
                keepOpen
              >
                <input type="hidden" name="event" value={e.id} />
                <input type="hidden" name="on" value="on" />
                <MemberPicker name="member" label="Member" />
              </FormDialog>
            ) : null
          }
        >
          {chosen ? null : (
            <nav aria-label="Answers" className="mb-3 flex gap-2">
              {(["yes", "no"] as const).map((value) => (
                <Link
                  key={value}
                  href={link(value)}
                  scroll={false}
                  aria-current={answer === value ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border px-4 text-[15px] font-semibold",
                    answer === value
                      ? "border-primary bg-tint text-primary-dark"
                      : "border-border-strong text-ink-soft hover:border-primary",
                  )}
                >
                  {value === "yes" ? "Will come" : "Cannot come"}
                </Link>
              ))}
            </nav>
          )}
          {names.length === 0 ? (
            <p className="text-[15px] text-ink-soft">{chosen ? "Nobody yet." : "Nobody."}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {names.map((n) => (
                <li key={n.member_id} className="flex items-center justify-between gap-3 py-1">
                  <Link
                    href={`/members/${n.member_id}`}
                    className="inline-flex min-h-11 min-w-0 items-center font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {n.name}
                  </Link>
                  <span className="flex shrink-0 items-center gap-2 text-sm text-ink-soft">
                    {chosen ? (ANSWER[n.answer] ?? "No answer yet") : n.number}
                    {chosen && coming ? (
                      <ConfirmAction
                        action={setEventPerson}
                        fields={{ ...own, member: n.member_id, on: "" }}
                        triggerLabel={
                          <>
                            Remove<span className="sr-only"> {n.name}</span>
                          </>
                        }
                        triggerVariant="ghost"
                        title={`Take ${n.name} off the list?`}
                        description="They are no longer asked, and their answer is gone."
                        confirmLabel="Take off"
                      />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pagination
            page={page}
            total={found.count ?? 0}
            hrefFor={(p) => link(answer, p)}
            className="mt-4"
          />
        </Panel>
        {e.event_date >= today ? (
          <div>
            <ConfirmAction
              action={cancelEvent}
              fields={{ ...own, cancel: e.cancelled ? "" : "on" }}
              triggerLabel={e.cancelled ? "It takes place after all" : "Cancel this event"}
              title={e.cancelled ? `Does ${e.name} take place?` : `Cancel ${e.name}?`}
              description={
                e.cancelled
                  ? "The answers are still there."
                  : "It stays on the list as cancelled, and nobody is invited any more. Tell the people who said they will come."
              }
              confirmLabel={e.cancelled ? "Yes, it does" : "Cancel the event"}
              variant={e.cancelled ? "primary" : "danger"}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}

const ANSWER: Record<string, string> = { yes: "Will come", no: "Cannot come" };
