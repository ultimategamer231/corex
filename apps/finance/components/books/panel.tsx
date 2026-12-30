"use client";

import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { askDevice } from "@/app/(app)/device/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { State } from "@/components/state";
import { forgetDevice, rememberAsking } from "@/lib/books/device";
import type { DeviceFile } from "@/lib/books/line";
import { fullName } from "@/lib/invoice-name";
import { words } from "@/words";
import { type Desk, useDesk } from "./desk";
import { OpeningForm } from "./opening-form";
import { SavedWork } from "./saved";
import { BackupButton, WaitingList } from "./waiting-list";

const W = words.device;
const PLACES: Record<string, string> = {
  invoice: "/invoices/",
  quote: "/invoices/quotes/",
  bill: "/bills/",
  money: "/transactions/",
  contact: "/counterparties/",
};

/** Everything about this device: the same page with and without internet. */
export function DevicePanel({ owner, saved }: { owner: boolean; saved?: string }) {
  const desk = useDesk();
  if (!desk || desk.file === undefined)
    return <div aria-busy="true" className="min-h-40 rounded-xl" />;
  const { file } = desk;
  if (!file) return <Start owner={owner} desk={desk} />;
  if (file.state === "asked")
    return (
      <Card className="max-w-2xl gap-1 p-4 sm:p-6">
        <h2 className="font-display text-[19px] font-bold">{W.start.asked}</h2>
        <p className="text-muted">{W.start.askedAbout(file.name)}</p>
      </Card>
    );
  if (file.state === "closed") return <Closed desk={desk} />;
  return <Inside desk={desk} file={file} saved={saved} />;
}

function Start({ owner, desk }: { owner: boolean; desk: Desk }) {
  const [id] = useState(() => crypto.randomUUID());
  return (
    <Card aria-labelledby="start-title" className="max-w-2xl p-4 sm:p-6">
      <h2 id="start-title" className="font-display text-[19px] font-bold">
        {W.start.title}
      </h2>
      <ul className="mt-3 mb-5 grid gap-2">
        {W.start.points.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
      <ActionForm
        action={async (previous, form) => {
          const state = await askDevice(previous, form);
          const { id: made, name } = state.data ?? {};
          if (state.status !== "success" || !made || !name) return state;
          await rememberAsking(made, name);
          // The browser may otherwise remove the data when the device is full.
          void navigator.storage?.persist?.().catch(() => false);
          await desk.talk();
          return { status: "success" };
        }}
        resetOnSuccess={false}
        aria-label={W.start.title}
      >
        <input type="hidden" name="id" value={id} />
        <FormField name="name" label={W.start.name} hint={W.start.nameHint} required>
          <Input maxLength={60} autoComplete="off" />
        </FormField>
        <p className="text-[15px] text-muted">{W.start.own}</p>
        <div>
          <SubmitButton
            variant="accent"
            size="lg"
            className="max-sm:w-full"
            pendingLabel={owner ? W.start.allowing : W.start.asking}
          >
            {owner ? W.start.allow : W.start.ask}
          </SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

function Closed({ desk }: { desk: Desk }) {
  const { work } = desk.count;
  return (
    <Card className="max-w-2xl gap-3 p-4 sm:p-6">
      <h2 className="font-display text-[19px] font-bold">{W.closed.title}</h2>
      <p className="text-muted">{W.closed.about}</p>
      {work > 0 ? <Alert tone="warning">{W.closed.waiting(work)}</Alert> : <p>{W.closed.fine}</p>}
      <div className="mt-2 flex flex-wrap gap-3">
        {work > 0 ? (
          <>
            <BackupButton urgent />
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">{W.closed.forgetYes}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle className="pr-10 text-xl font-bold">{W.closed.forgetAsk}</DialogTitle>
                <DialogDescription>{W.closed.forgetAbout}</DialogDescription>
                <div className="flex flex-wrap gap-3">
                  <DialogClose asChild>
                    <Button variant="secondary">{words.buttons.cancel}</Button>
                  </DialogClose>
                  <Button variant="danger" onClick={() => void forgetDevice()}>
                    {W.closed.forgetYes}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </>
        ) : (
          <Button onClick={() => void forgetDevice()}>{W.closed.forget}</Button>
        )}
      </div>
    </Card>
  );
}

function Inside({ desk, file, saved }: { desk: Desk; file: DeviceFile; saved?: string }) {
  const { me, lists, waiting, reports, count, quiet, attention, link, refresh } = desk;
  const [kind = "", id] = (saved ?? "").split(".");
  const work = waiting.find((w) => w.id === id);
  const wrap = file.people[me.id]?.wrap;
  const place = PLACES[kind];
  return (
    <div className="flex flex-col gap-5">
      {work && lists ? <SavedWork work={work} lists={lists} /> : null}
      {/* It has arrived while the page was open. */}
      {id && !work && place && attention === 0 && link === "ok" ? (
        <Alert tone="success" className="w-full">
          {`${W.waiting.none} `}
          <Link href={place + id} className="font-semibold underline underline-offset-[3px]">
            {W.waiting.look}
          </Link>
        </Alert>
      ) : null}
      {attention > 0 ? (
        <Alert tone="warning" className="w-full">
          {`${W.waiting.attention(attention)} `}
          <Link href="/attention" className="font-semibold underline underline-offset-[3px]">
            {W.waiting.look}
          </Link>
        </Alert>
      ) : null}
      {quiet === "file" && count.work > 0 ? (
        <Alert tone="warning" className="flex w-full flex-wrap items-center gap-3">
          <span className="min-w-0 flex-1 basis-72">{W.waiting.fileNow}</span>
          <BackupButton urgent />
        </Alert>
      ) : null}
      {wrap || !lists ? null : (
        <OpeningForm me={me} reports={reports} done={() => void refresh()} />
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <WaitingList desk={desk} />
        <About desk={desk} file={file} />
      </div>
      {count.work > 0 && quiet !== "file" ? (
        <Card className="items-start gap-3 p-4 sm:p-6">
          <p className="max-w-2xl text-muted">{W.waiting.fileAbout}</p>
          <BackupButton />
        </Card>
      ) : null}
    </div>
  );
}

function About({ desk, file }: { desk: Desk; file: DeviceFile }) {
  const { lists, me, reports, inside, refresh, share } = desk;
  const [lasting, setLasting] = useState<boolean>();
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    const ask = navigator.storage?.persisted?.() ?? Promise.resolve(false);
    void ask.then(setLasting, () => setLasting(false));
  }, []);
  const wrap = file.people[me.id]?.wrap;
  const heard = new Intl.DateTimeFormat("en-GB", {
    timeZone: lists?.timezone ?? "UTC",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(file.heard));
  const prefix = lists?.selling?.paper.look.invoice_prefix ?? "";
  const numbers =
    file.numbers === "device"
      ? W.state.numbersOwn(fullName(`${prefix}${file.series}-`, file.invoice + 1))
      : file.holds
        ? W.state.numbersOne
        : W.state.numbersOther;
  if (changing)
    return (
      <OpeningForm
        me={me}
        reports={reports}
        done={() => {
          setChanging(false);
          void refresh();
        }}
      />
    );
  return (
    <Card aria-labelledby="about-device">
      <CardHead id="about-device" title={file.name} line>
        <State look="done">{W.state.fine}</State>
      </CardHead>
      <ul className="divide-y divide-border">
        <li className="px-4 py-3 sm:px-6">{W.state.heard(heard)}</li>
        {reports && lists ? (
          <li className="px-4 py-3 sm:px-6">
            <span role="status">
              {share === 100 ? W.state.filled : W.state.filling(share ?? 0)}
            </span>
          </li>
        ) : null}
        {wrap ? (
          <li className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1.5 sm:px-6">
            {W.opening.now[wrap.way]}
            {inside ? null : (
              <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>
                {W.opening.change}
              </Button>
            )}
          </li>
        ) : (
          <li className="px-4 py-3 font-medium text-warning sm:px-6">{W.opening.none}</li>
        )}
        {lists?.selling ? <li className="px-4 py-3 sm:px-6">{numbers}</li> : null}
        <li className="px-4 py-3 sm:px-6">{W.state.keep(file.keepDays)}</li>
        {lasting === undefined ? null : (
          <li className="px-4 py-3 sm:px-6">
            {lasting ? W.state.lasting : W.state.notLasting}
            {lasting ? null : <p className="mt-1 text-[15px] text-muted">{W.state.home}</p>}
          </li>
        )}
      </ul>
    </Card>
  );
}
