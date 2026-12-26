"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, CircleCheck, QrCode } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { PagePreview } from "@/components/page-preview";
import { Panel, ToolPage } from "@/components/tool-page";
import { lightColors, readyColors } from "@/content/colors";
import { useAccount } from "@/lib/account";
import type { Draw } from "@/lib/draw/drawing";
import { loadFonts } from "@/lib/draw/fonts";
import { useDrawing } from "@/lib/draw/use-drawing";
import type { CodeProblem } from "@/lib/qr/check";
import { codeFits, type CodeLook } from "@/lib/qr/code";
import { codeContent, codeWords } from "@/lib/qr/content";
import { qrDraft, qrToSave } from "@/lib/qr/draft";
import { codeOnly, qrPicture } from "@/lib/qr/picture";
import { followContent } from "@/lib/qr/poster-words";
import { useDraft } from "@/lib/use-draft";
import { usePicture } from "@/lib/use-picture";
import { useStep } from "@/lib/use-step";
import { useWarm } from "@/lib/warm";
import { type Change, KindChoice, QrFields } from "./qr-fields";
import { editText, joinPage, QrJoin, QrReady, type QrStep } from "./qr-ready";
import { QrProblems, QrStatus } from "./qr-status";
import { QrStyle, WordsField } from "./qr-style";
import { useCheck } from "./use-check";

const tooMuch: CodeProblem[] = ["too-much"];
const steps = ["make", "ready", "look", "join", "after"] as const satisfies QrStep[];

export function QrTool() {
  const { value: draft, set, ready } = useDraft("qr", qrDraft, qrToSave);
  const change = useCallback<Change>(
    (part) => set((before) => followContent(before, { ...before, ...part })),
    [set],
  );
  const [wanted, go] = useStep(steps);
  const person = useAccount();
  const [styled, setStyled] = useState(false);

  // The picture follows a moment later, so typing stays quick on a slow phone.
  const shown = useDeferredValue(draft);
  const content = useMemo(() => codeContent(shown), [shown]);
  const logo = usePicture(shown.logo);
  const { text } = content;
  const { color, ground, logoSize } = shown;
  const look = useMemo<CodeLook | null>(
    () => (text && logo !== undefined ? { text, color, ground, logo, logoSize } : null),
    [text, color, ground, logo, logoSize],
  );
  const fits = useMemo(() => !look || codeFits(look.text, look.logo !== null), [look]);
  const words = codeWords(shown);
  const draw = useMemo<Draw | null>(
    () =>
      look && fits
        ? (report) => [qrPicture(look, words, false, report), codeOnly(look, report)]
        : null,
    [look, fits, words],
  );
  const { drawing, problem, again } = useDrawing(draw);
  const current = drawing && drawing.of === draw ? drawing : null;
  const { checked, scanAgain } = useCheck(current?.pages[0], look);
  useWarm(() => [
    // The last file has the letters that only some languages use.
    loadFonts(["display-800", "sans-400", "sans-700", "sans-700-more"]),
    import("jsqr"),
    editText(),
    joinPage(),
  ]);

  const state = content.empty ? "empty" : !content.text ? "unfinished" : fits ? checked : tooMuch;
  const problems = Array.isArray(state) ? state : null;
  // A later step opens only with a code that was scanned well, also from its own address.
  const unfinished =
    ready &&
    // Right after opening, the saved work is there a moment before its picture.
    shown === draft &&
    wanted !== "make" &&
    (problem !== null || (state !== "good" && state !== "waiting"));
  // Somebody who comes back from the email app goes on signing in, also when the code must be
  // finished again, such as the password of a Wi-Fi that is not saved.
  const joining = unfinished && wanted === "join" && !person;
  const early = unfinished && !joining;
  useEffect(() => {
    if (early) go("make", true);
  }, [early, go]);

  if (joining) return <QrJoin onDone={() => go("make", true)} onBack={() => go("make", true)} />;
  if (wanted !== "make" && !early) {
    // The finished page scans itself again, with its own look, before anything is handed out.
    if (ready && look)
      return (
        <QrReady draft={draft} look={look} words={words} step={wanted} go={go} change={change} />
      );
    return (
      <ToolPage title="Checking your code" trail={[{ name: "QR codes" }]}>
        <Panel className="mx-auto flex min-h-64 max-w-[640px] items-center justify-center p-8">
          <p role="status" className="text-ink-soft">
            We scan the finished picture for you.
          </p>
        </Panel>
      </ToolPage>
    );
  }

  const page = drawing?.pages;
  const next = (label: string) =>
    state === "no-reader" ? (
      <Button className="mt-3 w-full" onClick={scanAgain}>
        Try again
      </Button>
    ) : (
      <Button
        variant="accent"
        className="mt-3 w-full lg:mt-6 lg:min-h-13 lg:text-base"
        disabled={state !== "good"}
        onClick={() => go("ready")}
      >
        {label}
      </Button>
    );
  const empty = (
    <div className="flex aspect-square w-full items-center justify-center rounded-lg border-2 border-dashed border-border text-muted">
      <QrCode className="size-1/3" strokeWidth={1.25} aria-hidden="true" />
    </div>
  );
  const never = (
    <p className="flex gap-2.5 rounded-xl bg-tint p-4 text-[15px] leading-snug text-primary-dark">
      <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span>
        This code never expires. After printing it cannot be changed, so check it first
        {content.text && content.shown && draft.kind !== "text" ? (
          <>
            : <b className="[overflow-wrap:anywhere]">{content.shown}</b>
          </>
        ) : null}
        .
      </span>
    </p>
  );
  const about = [
    readyColors.find((c) => c.color === draft.color)?.name ?? "Own color",
    lightColors.find((c) => c.color === draft.ground)?.color === "#ffffff"
      ? null
      : "own background",
    draft.logo ? "with your logo" : "no logo",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <ToolPage title="Make a QR code" trail={[{ name: "QR codes" }]}>
      <Panel className="overflow-hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
        <div
          className={cn(
            "flex items-center gap-4 border-b p-4 lg:hidden",
            problems ? "border-notice-border bg-warning-subtle" : "border-border bg-surface",
          )}
        >
          <div className="w-[132px] shrink-0 overflow-hidden rounded-xl border border-border bg-white">
            {page?.[1] && !content.empty ? <PagePreview page={page[1]} label="QR code" /> : empty}
          </div>
          <QrStatus state={state} hasLogo={draft.logo !== null}>
            {problems ? null : next("Next")}
          </QrStatus>
        </div>

        <fieldset
          disabled={!ready}
          className="grid min-w-0 content-start gap-6 p-4 pt-5 pb-6 lg:p-9"
        >
          <legend className="sr-only">Your QR code</legend>
          {problem ? (
            <div
              role="alert"
              className="rounded-xl border border-notice-border bg-notice-subtle p-4"
            >
              <p className="font-semibold">{problem}</p>
              <Button variant="outline" className="mt-3" onClick={again}>
                Try again
              </Button>
            </div>
          ) : null}
          {problems ? <QrProblems problems={problems} draft={draft} change={change} /> : null}
          <KindChoice value={draft.kind} change={change} />
          <QrFields key={draft.kind} draft={draft} change={change} errors={content.errors} />
          <WordsField draft={draft} change={change} />
          {current?.missing.length ? (
            <p className="text-sm text-warning">
              We cannot print these signs, so they are left out: {current.missing.join(" ")}
            </p>
          ) : null}
          <button
            type="button"
            aria-expanded={styled}
            aria-controls="qr-style"
            onClick={() => setStyled(!styled)}
            className="flex min-h-14 cursor-pointer items-center gap-3 border-y border-border py-3 text-left lg:hidden"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Color and logo</span>
              <span className="block text-sm text-muted">{about}</span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-5 shrink-0 text-primary transition-transform duration-200",
                styled && "rotate-180",
              )}
            />
          </button>
          <div id="qr-style" className={cn("grid gap-6", !styled && "max-lg:hidden")}>
            <QrStyle draft={draft} change={change} />
          </div>
          <div className="lg:hidden">{never}</div>
        </fieldset>

        <div className="border-l border-border bg-surface p-9 max-lg:hidden">
          <div className="sticky top-6">
            <div className="mx-auto w-full max-w-[336px] overflow-hidden rounded-2xl border border-border bg-white">
              {page?.[0] && !content.empty ? (
                <PagePreview page={page[0]} label="QR code" />
              ) : (
                <div className="p-8">{empty}</div>
              )}
            </div>
            <div className="mt-6">
              <QrStatus state={state} hasLogo={draft.logo !== null}>
                <div className="mt-4">{never}</div>
                {problems ? null : next("Next: poster, card or picture")}
              </QrStatus>
            </div>
          </div>
        </div>
      </Panel>
    </ToolPage>
  );
}
