"use client";

import { Button } from "@corex/ui/components/button";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, CardHead } from "@/components/card";
import { Ten } from "@/components/home/ten";
import { Working } from "@/components/spinner";
import { backup, type Waiting } from "@/lib/books/device";
import type { WorkKind } from "@/lib/books/work";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { type Desk, useDesk } from "./desk";

const W = words.device.waiting;

/** What was written down here and is not with the others yet. */
export function WaitingList({
  desk,
  kinds,
  empty = W.none,
  title = W.title,
}: {
  desk: Desk;
  /** Only these, for the page of one kind of work. */
  kinds?: readonly WorkKind[];
  empty?: string;
  title?: string;
}) {
  const { waiting, lists, count, busy, link, talk } = desk;
  const mine = kinds ? waiting.filter((w) => kinds.includes(w.kind)) : waiting;
  const locked = kinds ? 0 : count.work - waiting.length;
  return (
    <Card aria-labelledby="waiting-work">
      <CardHead id="waiting-work" title={title} line>
        {mine.length > 0 && !kinds && link !== null ? (
          <Button
            variant="secondary"
            size="sm"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) void talk();
            }}
          >
            {busy ? <Working>{W.sending}</Working> : W.send}
          </Button>
        ) : null}
      </CardHead>
      {mine.length > 0 && lists ? (
        <Ten
          label={title}
          items={mine.map((w) => (
            <Row key={w.id} work={w} desk={desk} />
          ))}
        />
      ) : null}
      {mine.length === 0 && locked === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{empty}</p>
      ) : null}
      {locked > 0 ? <p className="px-4 py-3 text-muted sm:px-6">{W.locked(locked)}</p> : null}
      {!kinds && count.photos > 0 ? (
        <p className="border-t border-border px-4 py-3 text-muted sm:px-6">
          {W.photos(count.photos)}
        </p>
      ) : null}
    </Card>
  );
}

function Row({ work, desk }: { work: Waiting; desk: Desk }) {
  const { lists } = desk;
  const show = useMemo(() => showFor(lists?.country ?? ""), [lists?.country]);
  const { kind, about, doc } = work;
  const name = kind === "money" ? W.kinds[about.side ?? "out"] : W.kinds[kind];
  const draft = about.finish === false;
  const detail = [
    doc?.number,
    about.who,
    typeof work.data.date === "string" && show.shortDay(work.data.date),
    draft && W.draft,
    kind === "invoice" && !draft && !doc?.number && W.numberLater,
  ];
  return (
    <li className="flex items-center justify-between gap-x-4 px-4 py-2.5 sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {doc && !draft ? (
            <Link
              href={`/device?saved=${kind}.${work.id}`}
              className="inline-flex min-h-11 items-center text-primary underline underline-offset-[3px]"
            >
              {name}
              <span className="sr-only">{`, ${W.look}`}</span>
            </Link>
          ) : (
            name
          )}
        </p>
        <p className="text-[15px] text-muted">{detail.filter(Boolean).join(", ")}</p>
      </div>
      {about.time ? <p className="shrink-0 font-semibold tabular-nums">{about.time}</p> : null}
      {about.total !== undefined && about.currency ? (
        <p className="shrink-0 font-semibold tabular-nums">
          {show.money(about.total, about.currency)}
        </p>
      ) : null}
    </li>
  );
}

/** A file with what was not sent, for the day a device breaks (FIN-43). */
export function BackupButton({ urgent = false }: { urgent?: boolean }) {
  const desk = useDesk();
  const [busy, setBusy] = useState(false);
  if (!desk?.file) return null;
  const { name } = desk.file;
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const file = await backup();
      if (!file) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = W.fileName(name, new Date().toISOString().slice(0, 10));
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      variant={urgent ? "primary" : "secondary"}
      aria-disabled={busy}
      onClick={() => void save()}
    >
      {busy ? <Working>{words.buttons.working}</Working> : W.file}
    </Button>
  );
}
