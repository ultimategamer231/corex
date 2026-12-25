"use client";

import { Button } from "@corex/ui/components/button";
import { ArrowLeft, CircleCheck, Copy, Pencil, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import type * as React from "react";
import { useCallback, useDeferredValue, useMemo, useState, useSyncExternalStore } from "react";
import { Choice } from "@/components/choice";
import { AfterDownload, GetFile, NextStep } from "@/components/finish";
import { LookPicker } from "@/components/look-picker";
import { PagePreview } from "@/components/page-preview";
import { PictureField } from "@/components/picture-field";
import { TextList } from "@/components/text-list";
import { Panel, ToolPage } from "@/components/tool-page";
import {
  type PosterBox,
  posterBoxes,
  type PosterLook,
  posterLookList,
  posterLooks,
} from "@/content/posters";
import { firstName, useAccount } from "@/lib/account";
import { pageToPicture } from "@/lib/draw/canvas";
import { type Draw, prepare } from "@/lib/draw/drawing";
import { pagesToPdf } from "@/lib/draw/pdf";
import { pageToSvg } from "@/lib/draw/svg";
import { useDrawing } from "@/lib/draw/use-drawing";
import { fileName } from "@/lib/files";
import { printedSquare, SMALLEST_SQUARE } from "@/lib/qr/check";
import type { CodeLook } from "@/lib/qr/code";
import type { QrDraft } from "@/lib/qr/draft";
import { qrPicture, sharpWidth } from "@/lib/qr/picture";
import { firstTexts, posterTexts, textsOf } from "@/lib/qr/poster-words";
import { cardPage, cardsPage, posterPage } from "@/lib/qr/posters";
import { website } from "@/lib/site";
import { type FilePlan, useMade } from "@/lib/use-made";
import { usePicture } from "@/lib/use-picture";
import type { Change } from "./qr-fields";
import { useCheck } from "./use-check";

export const editText = () => import("@/components/edit-text");
const EditText = dynamic(editText, { ssr: false });
export const joinPage = () => import("@/components/account/join").then((m) => m.Join);
const Join = dynamic(joinPage, { ssr: false });

type Form = QrDraft["form"];
export type QrStep = "make" | "ready" | "look" | "join" | "after";

type About = {
  value: Form;
  name: string;
  ready: string;
  about: string;
  end: string;
  detail: string;
};
const poster: About = {
  value: "poster",
  name: "A4 poster",
  ready: "Your poster is ready",
  about: "A PDF to print, or to send to a printing shop.",
  end: "poster.pdf",
  detail: "A4, 1 page",
};
const forms: About[] = [
  poster,
  {
    value: "cards",
    name: "Table cards",
    ready: "Your table cards are ready",
    about: "Four cards on one A4 page. Print it, then cut along the lines.",
    end: "table-cards.pdf",
    detail: "A4, 1 page",
  },
  {
    value: "picture",
    name: "Picture",
    ready: "Your QR code is ready",
    about: "For WhatsApp, Facebook, a flyer or a sign.",
    end: "qr-code.png",
    detail: "Picture",
  },
  {
    value: "svg",
    name: "SVG",
    ready: "Your QR code is ready",
    about: "For a printing shop or a designer. It stays sharp at any size.",
    end: "qr-code.svg",
    detail: "SVG",
  },
];

const never = () => () => undefined;
const canCopy = () =>
  typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";

function CopyPicture({ blob }: { blob: Blob }) {
  const can = useSyncExternalStore(never, canCopy, () => false);
  const [done, setDone] = useState<string | null>(null);
  if (!can) return null;
  return (
    <div className="mt-2.5">
      <Button
        variant="secondary"
        size="lg"
        className="w-full"
        onClick={() => {
          navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(
            () => setDone("Copied. Paste it in WhatsApp, Word or a design."),
            () => setDone("This browser did not allow it. Use Download."),
          );
        }}
      >
        <Copy aria-hidden="true" />
        Copy picture
      </Button>
      <p role="status" className="text-sm text-ink-soft not-empty:mt-2">
        {done}
      </p>
    </div>
  );
}

/** Signing up from here; the finished code waits. */
export function QrJoin(
  props: Pick<React.ComponentProps<typeof Join>, "waiting" | "onDone" | "onBack">,
) {
  const [mode, setMode] = useState<"join" | "sign-in">("join");
  return (
    <Join
      mode={mode}
      onMode={setMode}
      tool="qr"
      trail={[{ name: "QR codes", path: "/qr" }, { name: "Free account" }]}
      {...props}
    />
  );
}

/** The finished code: choose a form and a look, change its texts, download it. */
export function QrReady({
  draft: typed,
  look: code,
  words,
  step,
  go,
  change,
}: {
  draft: QrDraft;
  look: CodeLook;
  words: string;
  step: Exclude<QrStep, "make">;
  go: (step: QrStep, replace?: boolean) => void;
  change: Change;
}) {
  // The boxes answer at once; the page follows a moment later.
  const draft = useDeferredValue(typed);
  const { form, poster: look } = draft;
  const printed = form === "poster" || form === "cards";
  const [open, setOpen] = useState<PosterBox | null>(null);
  const person = useAccount() ?? null;
  const [welcomed, setWelcomed] = useState(false);
  // Without an account every download has the line (ACC-07).
  const line = !person;
  const photo = usePicture(draft.photo);
  const texts = useMemo(() => posterTexts(draft), [draft]);
  // The drawing depends on the words themselves, not on the object around them.
  const saved = JSON.stringify(texts);

  const page = useCallback(
    (look: PosterLook, mark: boolean, report: Parameters<Draw>[0]) => {
      const poster = {
        look,
        code,
        photo: photo ?? null,
        texts: JSON.parse(saved) as typeof texts,
      };
      return form === "cards"
        ? [cardsPage(poster, mark, report), cardPage(poster, mark, report)]
        : [posterPage(poster, mark, report)];
    },
    [form, code, photo, saved],
  );
  const draw = useMemo<Draw | null>(
    () =>
      photo === undefined
        ? null
        : (report) => (printed ? page(look, line, report) : [qrPicture(code, words, line, report)]),
    [photo, printed, page, look, code, words, line],
  );
  const { drawing, problem: noDrawing, again: drawAgain } = useDrawing(draw);
  const current = drawing && drawing.of === draw ? drawing.pages : null;
  // A card is scanned alone, as on a table.
  const single = current?.[form === "cards" ? 1 : 0];
  const { checked, scanAgain } = useCheck(single, code);

  const about = forms.find(({ value }) => value === form) ?? poster;
  const logo = draft.logo?.data;
  const business = texts.business.trim();
  const plan = useMemo<FilePlan | null>(() => {
    if (!draw) return null;
    const pages = async () => (await prepare(draw)).pages;
    const first = async () => {
      const [first] = await pages();
      if (!first) throw new Error("nothing drawn");
      return first;
    };
    const title = words || "QR code";
    return {
      name: `${fileName(printed ? business || words : words || draft.kind)}-${about.end}`,
      detail: about.detail,
      make: async () => {
        if (form === "picture") return pageToPicture(await first(), sharpWidth(code, 1400));
        if (form === "svg")
          return new Blob([pageToSvg(await first(), title, logo ? [logo] : [])], {
            type: "image/svg+xml",
          });
        const made = await pagesToPdf([await first()], { title, made: new Date() });
        return new Blob([made], { type: "application/pdf" });
      },
    };
  }, [draw, form, printed, about, code, words, business, draft.kind, logo]);
  const tooSmall = printed && single ? printedSquare(single, code) < SMALLEST_SQUARE : false;
  const { made, problem, again } = useMade(checked === "good" && !tooSmall ? plan : null);

  // All looks at once, only while the person chooses.
  const drawAll = useMemo<Draw | null>(
    () =>
      step === "look" && photo !== undefined
        ? (report) => posterLookList.flatMap((look) => page(look, line, report).slice(-1))
        : null,
    [step, photo, page, line],
  );
  const { drawing: all } = useDrawing(drawAll);

  const shown = drawing?.pages[0];
  const edited = open
    ? {
        label: posterBoxes[open].label,
        longest: posterBoxes[open].longest,
        value: posterTexts(typed)[open],
        first: firstTexts(typed)[open],
      }
    : null;
  const setText = (value: string) => {
    if (open === "words") change({ words: value });
    else if (open) change({ texts: { ...typed.texts, [open]: value } });
  };
  const putBack = () => {
    if (open === "words") change({ words: null });
    else if (open)
      change({
        texts: Object.fromEntries(Object.entries(typed.texts).filter(([box]) => box !== open)),
      });
  };
  const trail = [{ name: "QR codes" }];

  // What stops the download, and the way out of it.
  const stop = noDrawing
    ? { text: noDrawing, action: "Try again", solve: drawAgain }
    : checked === "no-reader"
      ? {
          text: "The part that scans your code could not be loaded. Check your internet.",
          action: "Try again",
          solve: scanAgain,
        }
      : Array.isArray(checked)
        ? {
            text: "We could not read the code on this page. Change its colors or its logo.",
            action: "Change the code",
            solve: () => go("make"),
          }
        : tooSmall
          ? form === "cards"
            ? {
                text: "There is too much in this code for a small card. Its squares would be too fine for a phone. Use the poster, or shorten the text in the code.",
                action: "Use the A4 poster",
                solve: () => change({ form: "poster" }),
              }
            : {
                text: "The code is too small on this look. Choose a look with a bigger code, or shorten your texts.",
                action: "Choose another look",
                solve: () => go("look"),
              }
          : null;

  if (step === "join" && line)
    return (
      <QrJoin
        waiting={
          plan
            ? {
                name: plan.name,
                picture: shown ? <PagePreview page={shown} label="Your file" /> : null,
              }
            : undefined
        }
        onDone={() => {
          setWelcomed(true);
          go("ready", true);
        }}
        onBack={() => go("ready", true)}
      />
    );

  if (step === "after" && plan && !stop && !problem)
    return (
      <ToolPage title={`${about.ready.replace(/ (is|are) ready/, " $1 saved")}`} trail={trail}>
        <Panel className="mx-auto max-w-[640px] overflow-hidden">
          <AfterDownload
            plan={plan}
            made={made}
            picture={shown ? <PagePreview page={shown} label="Your file" /> : null}
          >
            <NextStep
              icon={<Pencil aria-hidden="true" />}
              title="Change this code"
              text="Everything is still here"
              onClick={() => go("make")}
            />
            <NextStep
              icon={<Plus aria-hidden="true" />}
              title="Get it in another form"
              text="Poster, table cards, picture or SVG"
              onClick={() => go("ready")}
            />
          </AfterDownload>
        </Panel>
        <p className="mx-auto mt-6 max-w-[640px] text-[15px] leading-relaxed text-ink-soft">
          Test it with two phones before you print many.
          <br />
          Want guests to come back?{" "}
          <a href={website.loyalty} className="font-bold text-primary underline underline-offset-4">
            See Corex Loyalty, stamp cards on the phone
          </a>
        </p>
      </ToolPage>
    );

  if (step === "look")
    return (
      <ToolPage title="Choose a look" trail={trail}>
        <Panel className="p-4 sm:p-6 lg:p-9">
          <p className="mb-4 text-ink-soft lg:text-[17px]">
            Your own {form === "cards" ? "card" : "poster"} in every look. Switch as often as you
            like.
          </p>
          <LookPicker
            label="Looks"
            options={posterLookList.map((value, i) => ({
              value,
              name: posterLooks[value],
              page: all?.pages[i],
            }))}
            value={look}
            onChange={(poster) => change({ poster })}
          />
          <div className="sticky bottom-0 -mx-4 mt-4 -mb-4 rounded-b-[20px] bg-background/95 p-4 sm:-mx-6 sm:-mb-6 lg:static lg:m-0 lg:mt-7 lg:flex lg:justify-end lg:p-0">
            <Button
              variant="accent"
              size="lg"
              className="w-full lg:w-auto lg:px-10"
              onClick={() => go("ready")}
            >
              Use this look
            </Button>
          </div>
        </Panel>
      </ToolPage>
    );

  return (
    <ToolPage title={about.ready} trail={trail}>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <div className="mx-auto w-full lg:sticky lg:top-6 lg:max-w-[560px]">
          <div
            className={
              printed
                ? "overflow-hidden rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border"
                : "mx-auto max-w-[300px] overflow-hidden rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border lg:max-w-[440px]"
            }
          >
            {shown ? (
              <PagePreview
                page={shown}
                label={about.name}
                onTap={(box) => setOpen(box as PosterBox)}
                active={open}
              />
            ) : (
              <div className={printed ? "aspect-[210/297]" : "aspect-square"} />
            )}
          </div>
          <p className="mt-3 text-center text-[15px] text-ink-soft">Tap any text to change it.</p>
          {drawing?.missing.length ? (
            <p role="status" className="mt-2 text-center text-[15px] text-warning">
              We cannot print these signs, so they are left out: {drawing.missing.join(" ")}
            </p>
          ) : null}
        </div>
        <div className="lg:rounded-[20px] lg:border lg:border-border lg:bg-background lg:p-8 lg:shadow-preview">
          {welcomed && person ? (
            <p
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-xl bg-tint p-4 font-semibold text-primary-dark"
            >
              <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
              Welcome, {firstName(person)}. The line is gone.
            </p>
          ) : null}
          <Button variant="ghost" className="-ml-3 text-primary" onClick={() => go("make")}>
            <ArrowLeft aria-hidden="true" />
            Change the code
          </Button>
          <div className="mt-3">
            <Choice
              label="What do you need?"
              options={forms}
              value={form}
              onChange={(form) => change({ form })}
            />
            <p className="mt-3 text-[15px] text-ink-soft">{about.about}</p>
          </div>
          {printed ? (
            <div className="mt-6 grid grid-cols-1 gap-6">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3">
                <p className="min-w-0">
                  <span className="block text-sm text-muted">Look</span>
                  <span className="block font-semibold">{posterLooks[look]}</span>
                </p>
                <Button variant="outline" onClick={() => go("look")}>
                  Choose a look
                </Button>
              </div>
              {look === "photo" ? (
                <PictureField
                  label="Your photo"
                  add="Add a photo"
                  value={draft.photo}
                  onChange={(photo) => change({ photo })}
                  longest={1600}
                  photo
                />
              ) : null}
              {business ? null : (
                <Button
                  variant="secondary"
                  className="min-h-12 w-full"
                  onClick={() => setOpen("business")}
                >
                  <Plus aria-hidden="true" />
                  Add the name of your business
                </Button>
              )}
              <TextList
                title={form === "cards" ? "Texts on the card" : "Texts on the poster"}
                about="Tap a text above, or open the list"
                texts={textsOf(look, form === "cards").map((box) => ({
                  box,
                  label: posterBoxes[box].label,
                  value: texts[box],
                }))}
                onOpen={(box) => setOpen(box as PosterBox)}
              />
            </div>
          ) : null}
          <div className={printed ? "mt-6" : "mt-7 border-t border-border pt-6"}>
            {stop ? (
              <div
                role="alert"
                className="rounded-xl border border-notice-border bg-notice-subtle p-4"
              >
                <p className="font-semibold">{stop.text}</p>
                <Button className="mt-3 w-full" onClick={stop.solve}>
                  {stop.action}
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
            {form === "picture" && made ? <CopyPicture blob={made.blob} /> : null}
          </div>
        </div>
      </div>
      <EditText
        text={edited}
        onChange={setText}
        onPutBack={putBack}
        onClose={() => setOpen(null)}
      />
    </ToolPage>
  );
}
