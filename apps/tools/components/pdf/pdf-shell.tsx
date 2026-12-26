"use client";

import { Button } from "@corex/ui/components/button";
import { ArrowLeft, CircleCheck, FileText, Files } from "lucide-react";
import dynamic from "next/dynamic";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { AfterDownload, GetFile, NextStep } from "@/components/finish";
import { Panel, ToolPage } from "@/components/tool-page";
import { ToolLink } from "@/components/tool-link";
import { pdfJobs, type PdfJobId } from "@/content/pdf";
import { firstName, useAccount } from "@/lib/account";
import { loadFonts } from "@/lib/draw/fonts";
import { type MakeResult, type Result, useResult } from "@/lib/pdf/use-result";
import { website } from "@/lib/site";
import { clearCount, subscribeStore } from "@/lib/store";
import type { FilePlan } from "@/lib/use-made";
import { useStep } from "@/lib/use-step";
import { useWarm } from "@/lib/warm";
import { Busy } from "./parts";

const joinPage = () => import("@/components/account/join").then((m) => m.Join);
const Join = dynamic(joinPage, { ssr: false });

const steps = ["work", "ready", "join", "after"] as const;

/**
 * "Clear everything" and "another file" start the tool again from nothing, which also closes
 * the files that are open on this page and lets go of their pictures.
 */
export function UntilCleared({
  children,
}: {
  children: (key: string, again: () => void) => ReactNode;
}) {
  const cleared = useSyncExternalStore(subscribeStore, clearCount, () => 0);
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((before) => before + 1), []);
  return children(`${cleared}-${round}`, again);
}

/**
 * `from` is what the file is made of. When it changes, a file made before no longer counts,
 * also for the Forward button of the browser.
 */
export function usePdfJob(make: MakeResult | null, from: unknown) {
  const [step, go] = useStep(steps);
  const line = !useAccount();
  const { making, start, cancel } = useResult();
  const [madeFrom, setMadeFrom] = useState<unknown>(null);
  const begin = useCallback(() => {
    if (!make) return;
    setMadeFrom(from);
    void start(make, line);
    go("ready");
  }, [make, from, start, line, go]);
  // Without a file this is the first step, for example after the page was loaded again.
  const shown = make && making.state !== "none" && madeFrom === from ? step : "work";
  return { step: shown, go, line, making, begin, cancel, make, start };
}
export type PdfJob = ReturnType<typeof usePdfJob>;

/** The frame of the five jobs: the work itself, then the file, the account and "what next". */
export function PdfShell({
  id,
  job,
  words,
  busyText,
  calm,
  preview,
  small,
  onNew,
  children,
}: {
  id: PdfJobId;
  job: PdfJob;
  /** "pages are ready" */
  words: string;
  busyText: string;
  calm: string;
  /** The finished file, as it will be downloaded. */
  preview: (result: Result) => ReactNode;
  /** The same as a small picture. */
  small?: ReactNode;
  /** Starts again with another file. */
  onNew: () => void;
  children: ReactNode;
}) {
  const { step, go, line, making, begin, cancel, make, start } = job;
  const person = useAccount() ?? null;
  const [mode, setMode] = useState<"join" | "sign-in">("join");
  const [welcomed, setWelcomed] = useState(false);
  const { title, name } = pdfJobs[id];
  const trail = [{ name: "PDF", path: "/pdf" }, { name }];
  // The letters are for the Corex line.
  useWarm(() => [joinPage(), loadFonts(["sans-400"])]);

  const result = making.state === "done" ? making.result : null;
  // After signing in, or out, the file is made once more: with the line or without it.
  const old = making.state === "done" && making.line !== line;
  useEffect(() => {
    if (old && make) void start(make, line);
  }, [old, make, start, line]);
  useEffect(() => {
    if (step === "after" && !result) go("ready", true);
  }, [step, result, go]);

  const plan = useMemo<FilePlan | null>(
    () =>
      result && {
        name: result.name,
        detail: result.detail,
        make: () => Promise.resolve(result.blob),
      },
    [result],
  );
  const made = useMemo(() => (plan && result ? { plan, blob: result.blob } : null), [plan, result]);
  const sign = small ?? (
    <span className="flex aspect-[210/297] items-center justify-center bg-white">
      <FileText className="size-9 text-primary" aria-hidden="true" />
    </span>
  );

  if (step === "join" && line)
    return (
      <Join
        mode={mode}
        onMode={setMode}
        tool="pdf"
        trail={[{ name: "PDF", path: "/pdf" }, { name: "Free account" }]}
        waiting={plan ? { name: plan.name, picture: sign } : undefined}
        onDone={() => {
          setWelcomed(true);
          go("ready", true);
        }}
        onBack={() => go("ready", true)}
      />
    );

  if (step === "after" && plan)
    return (
      <ToolPage title="Your file is saved" trail={trail} asks={false}>
        <Panel className="mx-auto max-w-[640px] overflow-hidden">
          <AfterDownload plan={plan} made={made} picture={sign}>
            <NextStep
              icon={<ArrowLeft aria-hidden="true" />}
              title="Change something"
              text="Your files are still open here"
              onClick={() => go("work")}
            />
            <NextStep
              icon={<Files aria-hidden="true" />}
              title="Do the same with another file"
              text="This one is closed here. It stays in your Downloads."
              onClick={() => {
                go("work");
                onNew();
              }}
            />
          </AfterDownload>
        </Panel>
        <p className="mx-auto mt-6 max-w-[640px] text-[15px] text-ink-soft">
          Need a workbook or a guide for your business?{" "}
          <a href={website.hub} className="font-bold text-primary underline underline-offset-4">
            Open the Business Hub
          </a>
        </p>
      </ToolPage>
    );

  if (step === "work")
    return (
      <ToolPage title={title} trail={trail} asks={false}>
        <Panel>{children}</Panel>
        <p className="mt-6 text-center">
          <ToolLink
            href="/pdf"
            className="inline-flex min-h-11 items-center gap-2 font-bold text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Another job with a PDF
          </ToolLink>
        </p>
      </ToolPage>
    );

  if (!result)
    return (
      <ToolPage title={title} trail={trail} asks={false}>
        <Panel className="mx-auto max-w-[640px]">
          {making.state === "failed" ? (
            <div role="alert" className="p-5 sm:p-8">
              <p className="text-xl font-extrabold tracking-[-0.02em]">That did not work</p>
              <p className="mt-2 leading-relaxed text-ink-soft">{making.problem}</p>
              <div className="mt-5 grid gap-2.5">
                <Button size="lg" onClick={begin}>
                  Try again
                </Button>
                <Button variant="secondary" size="lg" onClick={() => go("work")}>
                  Go back
                </Button>
              </div>
            </div>
          ) : (
            <Busy
              progress={making.state === "busy" ? making.progress : null}
              words={words}
              text={busyText}
              calm={calm}
              onCancel={() => {
                cancel();
                go("work", true);
              }}
            />
          )}
        </Panel>
      </ToolPage>
    );

  return (
    <ToolPage title="Your file is ready" trail={trail} asks={false}>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <Panel className="order-2 p-4 sm:p-6 lg:order-1">{preview(result)}</Panel>
        <Panel className="order-1 p-5 sm:p-8 lg:sticky lg:top-6 lg:order-2">
          {welcomed && person ? (
            <p
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-xl bg-tint p-4 font-semibold text-primary-dark"
            >
              <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
              Welcome, {firstName(person)}. The line is gone.
            </p>
          ) : null}
          {result.note ? (
            <p
              role="status"
              className="mb-4 rounded-xl border border-notice-border bg-notice-subtle p-4 text-[15px] text-notice"
            >
              {result.note}
            </p>
          ) : null}
          {plan ? (
            <GetFile
              plan={plan}
              made={made}
              problem={null}
              again={begin}
              onSaved={() => go("after")}
              person={person}
              onJoin={() => go("join")}
            />
          ) : null}
          <Button
            variant="ghost"
            className="mt-4 w-full text-primary"
            onClick={() => go("work", true)}
          >
            <ArrowLeft aria-hidden="true" />
            Change something
          </Button>
        </Panel>
      </div>
    </ToolPage>
  );
}
