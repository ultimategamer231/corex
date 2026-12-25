"use client";

import { useOffline } from "@corex/core/offline/react";
import { Panel } from "@corex/ui/components/dashboard";
import { cn } from "@corex/ui/lib/utils";
import { Check, Clock } from "lucide-react";
import { Lines } from "@/components/bits";
import { clockTime } from "@/lib/board";
import { lookOf, workWords } from "@/lib/offline/words";
import { useDesk, useOfflineDevice } from "./context";
import { WORK_ICON } from "./words";

/** Everything done here that the server does not have yet. Nobody can throw it away. */
export function WaitingToSend() {
  const { items } = useOffline();
  const { file, work } = useOfflineDevice();
  const ids = new Set(items.map((i) => i.id));
  const list = work.filter((w) => ids.has(w.id));
  const phone = file.copy.kind === "house";
  if (list.length === 0) return null;
  const look = lookOf(file, work);
  return (
    <Panel
      id="waiting"
      title="Waiting to be sent"
      caption={`${list.length} on this ${phone ? "phone" : "computer"}`}
    >
      <Lines className="max-h-96 overflow-y-auto">
        {list.map((w) => {
          const words = workWords(w, look);
          return (
            <li key={w.id} className="flex gap-3 py-2.5">
              <span aria-hidden="true" className="pt-0.5 text-primary [&_svg]:size-[18px]">
                {WORK_ICON[w.kind]}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold wrap-anywhere">{words.title}</span>
                <span className="block text-sm text-ink-soft">
                  {words.detail}, {clockTime(w.at, file.copy.timezone)}
                </span>
              </span>
            </li>
          );
        })}
      </Lines>
    </Panel>
  );
}

function Points({ works, list }: { works: boolean; list: string[] }) {
  const Icon = works ? Check : Clock;
  return (
    <ul className="flex flex-col gap-2.5 text-[15px]">
      {list.map((text) => (
        <li key={text} className={cn("flex gap-2.5", !works && "text-ink-soft")}>
          <Icon
            aria-hidden="true"
            className={cn("mt-0.5 size-[18px] shrink-0", works ? "text-primary" : "text-muted")}
          />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function WhatWorks() {
  const { desk } = useDesk();
  const kept = desk.kept.map((r) => r.number).join(", ");
  return (
    <>
      <Panel id="works" title="Works without internet">
        <Points
          works
          list={[
            "Rooms, calendar and bills of guests who are here",
            "Check in a guest who has a booking",
            kept
              ? `Walk-in guests for tonight in the rooms kept for this computer: ${kept}`
              : "Walk-in guests in the rooms kept for this computer. There are none now",
            "Cash and mobile money, with a receipt",
            "Extras on a bill",
            "Check-out when all is paid",
            "Clean rooms and problems",
            "Counting the cash",
          ]}
        />
      </Panel>
      <Panel id="waits" title="Waits for the internet">
        <Points
          works={false}
          list={[
            "A new booking is written down, and confirmed later",
            "Any other room, or a longer stay",
            "Discounts, refunds and open bills",
            "Closing the day",
          ]}
        />
      </Panel>
    </>
  );
}
