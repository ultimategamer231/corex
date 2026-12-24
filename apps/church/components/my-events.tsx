"use client";

import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Button } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { BookOpen, CalendarDays, Check } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { answerEvent } from "@/app/(member)/actions";
import { readPassage } from "@/lib/bible";
import { hour, longDay } from "@/lib/door";
import type { MyEvent } from "@/lib/my-page";

/** One event, with the member's own answer. */
export function MyEventCard({ event, level = 2 }: { event: MyEvent; level?: 2 | 3 }) {
  const [state, action, pending] = useActionState(answerEvent, { status: "idle" as const });
  const Title = `h${level}` as "h2" | "h3";
  const passage = event.reading ? readPassage(event.reading) : null;
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary-dark">
          <CalendarDays aria-hidden="true" className="size-[22px]" />
        </span>
        <div className="min-w-0 flex-1">
          <Title className="font-sans text-[17px] font-semibold break-words">{event.name}</Title>
          <p className="text-[15px] break-words text-ink-soft">
            {longDay(event.event_date)}, {hour(event.starts_at)}
            {event.place ? `, ${event.place}` : ""}
          </p>
          {event.part ? (
            <p className="mt-1 text-[15px] font-semibold break-words text-primary-dark">
              Your part: {event.part}
            </p>
          ) : null}
          {event.reading ? (
            passage ? (
              <Link
                href={`/my/bible?at=${encodeURIComponent(event.reading)}`}
                className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-primary underline-offset-4 hover:underline"
              >
                <BookOpen aria-hidden="true" className="size-4" />
                {event.reading}
              </Link>
            ) : (
              <p className="text-[15px] text-ink-soft">{event.reading}</p>
            )
          ) : null}
        </div>
        {event.cancelled ? <Badge variant="danger">Cancelled</Badge> : null}
      </div>
      {event.cancelled ? null : (
        <form
          action={action}
          aria-label={`Will you come to ${event.name}?`}
          className="grid grid-cols-2 gap-2.5"
        >
          <input type="hidden" name="event" value={event.id} />
          {(["yes", "no"] as const).map((answer) => {
            const chosen = event.answer === answer;
            return (
              <Button
                key={answer}
                type="submit"
                name="answer"
                value={answer}
                aria-pressed={chosen}
                disabled={pending}
                variant={chosen || (!event.answer && answer === "yes") ? "primary" : "secondary"}
                className="px-2"
              >
                {chosen ? <Check aria-hidden="true" /> : null}
                {answer === "yes" ? "I will come" : "I cannot come"}
              </Button>
            );
          })}
        </form>
      )}
      {state.status === "error" ? <Alert tone="danger">{state.message}</Alert> : null}
    </Card>
  );
}
