"use client";

import { Button } from "@corex/ui/components/button";
import { ChevronRight, CircleCheck, Lightbulb, Pencil } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { ColorPick } from "@/components/color-pick";
import { AfterDownload, GetFile, NextStep } from "@/components/finish";
import { PagePreview } from "@/components/page-preview";
import { TextList } from "@/components/text-list";
import { Panel, ToolPage } from "@/components/tool-page";
import { readyColors } from "@/content/colors";
import { cvNeverAsk } from "@/content/cv";
import { firstName, useAccount } from "@/lib/account";
import { adviceFor } from "@/lib/cv/advice";
import { boxesOf, boxOf, putTitleBack, setBox } from "@/lib/cv/boxes";
import { type Cv, cvFile } from "@/lib/cv/draft";
import { cvColor, wantedColor } from "@/lib/cv/looks";
import { useCvDraw } from "@/lib/cv/use-cv-draw";
import { prepare } from "@/lib/draw/drawing";
import { pagesToPdf } from "@/lib/draw/pdf";
import { useDrawing } from "@/lib/draw/use-drawing";
import { type FilePlan, useMade } from "@/lib/use-made";
import type { ChangeCv } from "./cv-form";

export const editText = () => import("@/components/edit-text");
const EditText = dynamic(editText, { ssr: false });
export const joinPage = () => import("@/components/account/join").then((m) => m.Join);
const Join = dynamic(joinPage, { ssr: false });

export type CvPart = "ready" | "join" | "after";
const trail = [{ name: "CV" }];

export function CvColor({ cv, change }: { cv: Cv; change: ChangeCv }) {
  const own = wantedColor({ ...cv, style: { ...cv.style, color: null } });
  const colors = readyColors.some(({ color }) => color === own)
    ? readyColors
    : [{ name: "Color of this look", color: own }, ...readyColors];
  return (
    <ColorPick
      label="Color"
      colors={colors}
      value={wantedColor(cv)}
      onChange={(color) =>
        change((before) => ({
          ...before,
          style: { ...before.style, color: color === own ? null : color },
        }))
      }
      hint={
        cvColor(cv) === wantedColor(cv)
          ? undefined
          : "This color is too light to read, so we print it darker."
      }
    />
  );
}

export function CvJoin({
  waiting,
  onDone,
  onBack,
}: Pick<React.ComponentProps<typeof Join>, "waiting" | "onDone" | "onBack">) {
  const [mode, setMode] = useState<"join" | "sign-in">("join");
  return (
    <Join
      mode={mode}
      onMode={setMode}
      tool="cv"
      trail={[{ name: "CV", path: "/cv" }, { name: "Free account" }]}
      waiting={waiting}
      onDone={onDone}
      onBack={onBack}
    />
  );
}

/** The finished CV: read the tips, tap its texts, download it. */
export function CvReady({
  cv,
  change,
  today,
  part,
  go,
  onForm,
  onBox,
}: {
  cv: Cv;
  change: ChangeCv;
  today: string;
  part: CvPart;
  go: (part: CvPart, replace?: boolean) => void;
  onForm: () => void;
  /** Back to the form, to this box. */
  onBox: (box: string) => void;
}) {
  const person = useAccount() ?? null;
  const [welcomed, setWelcomed] = useState(false);
  const line = !person;
  const [open, setOpen] = useState<{ name: string; first: string } | null>(null);
  const { draw } = useCvDraw(cv, line);
  const { drawing, problem: noDrawing, again: drawAgain } = useDrawing(draw);
  const pages = drawing?.pages ?? [];
  const count = pages.length;
  const tips = useMemo(() => adviceFor(cv, today), [cv, today]);
  const noName = !cv.name.trim();

  const file = cvFile(cv);
  const author = cv.name.trim();
  const plan = useMemo<FilePlan | null>(() => {
    if (!draw || count === 0) return null;
    return {
      name: `${file}.pdf`,
      detail: `A4, ${count} ${count === 1 ? "page" : "pages"}`,
      make: async () => {
        const { pages } = await prepare(draw);
        const made = await pagesToPdf(pages, {
          title: `CV of ${author}`,
          author,
          made: new Date(),
        });
        return new Blob([made], { type: "application/pdf" });
      },
    };
  }, [draw, count, file, author]);
  const { made, problem, again } = useMade(noName ? null : plan);

  const openBox = useCallback(
    (name: string) => {
      const box = boxOf(cv, name);
      if (box) setOpen({ name, first: box.title ?? box.value });
    },
    [cv],
  );
  const box = open ? boxOf(cv, open.name) : null;
  const edited =
    open && box
      ? {
          ...box,
          first: open.first,
          error: open.name === "name" && noName ? "Type your name." : undefined,
          heading: box.title === undefined ? undefined : "Change this title",
        }
      : null;

  const [first] = pages;
  const small = first ? <PagePreview page={first} label="Your file" /> : null;

  if (part === "join" && line)
    return (
      <CvJoin
        waiting={plan ? { name: plan.name, picture: small } : undefined}
        onDone={() => {
          setWelcomed(true);
          go("ready", true);
        }}
        onBack={() => go("ready", true)}
      />
    );

  if (part === "after" && plan && !noName && !problem && !noDrawing)
    return (
      <ToolPage title="Your CV is saved" trail={trail}>
        <Panel className="mx-auto max-w-[640px] overflow-hidden">
          <AfterDownload plan={plan} made={made} picture={small}>
            <NextStep
              icon={<Pencil aria-hidden="true" />}
              title="Change your CV"
              text="Everything is still here"
              onClick={onForm}
            />
          </AfterDownload>
        </Panel>
        <p className="mx-auto mt-6 max-w-[640px] text-[17px] font-semibold">
          Good luck with your application.
        </p>
      </ToolPage>
    );

  return (
    <ToolPage title={noName ? "Your CV" : "Your CV is ready"} trail={trail}>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <div className="mx-auto w-full lg:max-w-[600px]">
          <div className="grid gap-4">
            {count ? (
              pages.map((page, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border"
                >
                  <PagePreview
                    page={page}
                    label={count > 1 ? `Your CV, page ${i + 1} of ${count}` : "Your CV"}
                    onTap={openBox}
                    active={open?.name}
                  />
                </div>
              ))
            ) : (
              <div className="aspect-[210/297] rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border" />
            )}
          </div>
          <p className="mt-3 text-center text-[15px] text-ink-soft">
            This is exactly what you download. Tap any text to change it.
          </p>
          {drawing?.missing.length ? (
            <p role="status" className="mt-2 text-center text-[15px] text-warning">
              We cannot print these signs, so they are left out: {drawing.missing.join(" ")}
            </p>
          ) : null}
        </div>
        <div className="lg:sticky lg:top-6 lg:rounded-[20px] lg:border lg:border-border lg:bg-background lg:p-8 lg:shadow-preview">
          {welcomed && person ? (
            <p
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-xl bg-tint p-4 font-semibold text-primary-dark"
            >
              <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
              Welcome, {firstName(person)}. The line is gone.
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-6">
            <Button variant="secondary" size="lg" className="w-full" onClick={onForm}>
              <Pencil aria-hidden="true" />
              Change your CV
            </Button>
            {tips.length || count > 2 ? (
              <section aria-labelledby="cv-tips">
                <h2
                  id="cv-tips"
                  className="flex items-center gap-2 text-xl font-extrabold tracking-[-0.02em]"
                >
                  <Lightbulb className="size-5 text-primary" aria-hidden="true" />
                  Before you send it
                </h2>
                <ul className="mt-2 border-b border-border">
                  {count > 2 ? (
                    <li className="border-t border-border py-3">
                      Your CV has {count} pages. Most employers read one or two. Try to leave out
                      older work.
                    </li>
                  ) : null}
                  {tips.map(({ box, text }) => (
                    <li key={box + text} className="border-t border-border">
                      <button
                        type="button"
                        onClick={() => onBox(box)}
                        className="group flex min-h-14 w-full cursor-pointer items-center gap-3 py-3 text-left"
                      >
                        <span className="min-w-0 flex-1 group-hover:underline group-hover:underline-offset-4">
                          {text}
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <CvColor cv={cv} change={change} />
            <TextList
              title="Texts on your CV"
              about="Tap a text on the page, or open the list"
              texts={boxesOf(
                cv,
                pages.flatMap((page) => page.spots.map(({ from }) => from)),
              ).map(({ name, label, value }) => ({ box: name, label, value }))}
              onOpen={openBox}
            />
            <p className="rounded-xl bg-surface p-4 text-[15px] leading-relaxed text-ink-soft">
              <b className="text-ink">{cvNeverAsk.title}</b> {cvNeverAsk.text}
            </p>
          </div>
          <div className="mt-6 border-t border-border pt-6">
            {noName || noDrawing ? (
              <div
                role="alert"
                className="rounded-xl border border-notice-border bg-notice-subtle p-4"
              >
                <p className="font-semibold">{noDrawing ?? "Type your name."}</p>
                <Button
                  className="mt-3 w-full"
                  onClick={() => (noDrawing ? drawAgain() : openBox("name"))}
                >
                  {noDrawing ? "Try again" : "Put it right"}
                </Button>
              </div>
            ) : plan ? (
              <GetFile
                plan={plan}
                made={made}
                problem={problem}
                again={again}
                onSaved={() => go("after")}
                person={person}
                onJoin={() => go("join")}
              />
            ) : null}
          </div>
        </div>
      </div>
      <EditText
        text={edited}
        onChange={(value) => open && change((before) => setBox(before, open.name, value))}
        onPutBack={() => {
          if (!open || !box) return;
          change((before) =>
            box.title === undefined
              ? setBox(before, open.name, open.first)
              : putTitleBack(before, open.name),
          );
        }}
        onClose={() => setOpen(null)}
      />
    </ToolPage>
  );
}
