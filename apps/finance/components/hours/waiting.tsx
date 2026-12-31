"use client";

import { Button } from "@corex/ui/components/button";
import { toast } from "@corex/ui/components/sonner";
import { Textarea } from "@corex/ui/components/textarea";
import Link from "next/link";
import { useMemo, useState } from "react";
import { approveHours, sendHoursBack } from "@/app/(app)/hours/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { DialogForm } from "@/components/settings/dialog-form";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { timeText } from "@/lib/hours";
import { showFor } from "@/lib/show";
import { words } from "@/words";

const W = words.hours;

export type WaitingHours = {
  id: string;
  day: string;
  who: string;
  project: string;
  note: string;
  minutes: number;
  /** False for their own hours: somebody else approves these. */
  may: boolean;
};

/** The hours of one page that wait: several are approved at once, or one goes back with a reason. */
export function WaitingTable({
  list,
  country,
  foot,
}: {
  list: WaitingHours[];
  country: string;
  foot: React.ReactNode;
}) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const show = useMemo(() => showFor(country), [country]);
  const free = list.filter((h) => h.may);
  const now = free.filter((h) => chosen.has(h.id));
  const toggle = (id: string, on: boolean) =>
    setChosen((old) => {
      const next = new Set(old);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <TableScroll
      label={W.tabs.waiting}
      head={
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <Button
            variant="secondary"
            size="sm"
            disabled={free.length === 0}
            onClick={() => setChosen(new Set(free.map((h) => h.id)))}
          >
            {W.chooseAll}
          </Button>
          <ActionForm
            action={approveHours}
            aria-label={W.approve}
            className="gap-2"
            onSuccess={({ message }) => {
              setChosen(new Set());
              if (message) toast.success(message);
            }}
          >
            <input type="hidden" name="ids" value={now.map((h) => h.id).join(",")} />
            <SubmitButton
              size="sm"
              variant="accent"
              disabled={now.length === 0}
              pendingLabel={words.buttons.working}
            >
              {now.length === 0 ? W.approve : W.approveChosen(show.count(now.length))}
            </SubmitButton>
          </ActionForm>
        </div>
      }
      foot={foot}
    >
      <Table>
        <thead>
          <tr>
            <Th className="w-11">
              <span className="sr-only">{W.chooseHead}</span>
            </Th>
            <Th>{W.day}</Th>
            <Th className="@max-lg:hidden">{W.person}</Th>
            <Th className="@max-2xl:hidden">{W.project}</Th>
            <Th className="@max-3xl:hidden">{W.note}</Th>
            <Th numeric>{W.time}</Th>
            <Th numeric>
              <span className="sr-only">{W.sendBack}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((h) => (
            <tr key={h.id}>
              <Td className="py-0">
                {h.may ? (
                  <label className="grid size-11 cursor-pointer place-items-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={chosen.has(h.id)}
                      onChange={(e) => toggle(h.id, e.target.checked)}
                    />
                    <span className="sr-only">{W.chooseOne(h.who, show.day(h.day))}</span>
                  </label>
                ) : null}
              </Td>
              <Td className="py-1">
                <Link
                  href={`/hours/${h.id}`}
                  className="inline-flex min-h-11 min-w-11 items-center font-medium whitespace-nowrap text-primary underline-offset-[3px] hover:underline"
                >
                  {show.day(h.day)}
                </Link>
                <span className="block pb-2 text-sm text-muted @2xl:hidden">
                  {[h.who, h.project].filter(Boolean).join(", ")}
                </span>
              </Td>
              <Td className="@max-lg:hidden">{h.who}</Td>
              <Td className="@max-2xl:hidden">{h.project}</Td>
              <Td className="max-w-80 truncate @max-3xl:hidden">{h.note}</Td>
              <Td numeric className="font-semibold">
                {timeText(h.minutes)}
              </Td>
              <Td numeric className="py-1">
                {h.may ? (
                  <SendBack id={h.id} named={W.chooseOne(h.who, show.day(h.day))} />
                ) : (
                  <span className="text-sm whitespace-normal text-muted">{W.own}</span>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

export function SendBack({ id, named }: { id: string; named: string }) {
  return (
    <DialogForm
      action={sendHoursBack}
      button={W.sendBack}
      named={named}
      small
      title={W.sendBack}
      about={W.sendBackAbout}
      save={W.sendBack}
      saving={words.buttons.working}
    >
      <input type="hidden" name="ids" value={id} />
      <FormField name="reason" label={W.reason} required>
        <Textarea rows={3} maxLength={500} />
      </FormField>
    </DialogForm>
  );
}
