"use client";

import { Button } from "@corex/ui/components/button";
import { ArrowLeft, Copy, Pencil, Plus } from "lucide-react";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Choice } from "@/components/choice";
import { AfterDownload, GetFile, NextStep } from "@/components/finish";
import { PagePreview } from "@/components/page-preview";
import { Panel, ToolPage } from "@/components/tool-page";
import { pageToPicture } from "@/lib/draw/canvas";
import { type Draw, prepare } from "@/lib/draw/drawing";
import { pageToSvg } from "@/lib/draw/svg";
import { useDrawing } from "@/lib/draw/use-drawing";
import { fileName } from "@/lib/files";
import type { CodeLook } from "@/lib/qr/code";
import type { QrDraft } from "@/lib/qr/draft";
import { qrPicture, sharpWidth } from "@/lib/qr/picture";
import { website } from "@/lib/site";
import { type FilePlan, useMade } from "@/lib/use-made";

type Form = "picture" | "svg";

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

/** The finished code: choose a form, download it, and what comes after. */
export function QrReady({
  draft,
  look,
  words,
  step,
  go,
}: {
  draft: QrDraft;
  look: CodeLook;
  words: string;
  step: "ready" | "after";
  go: (step: "make" | "ready" | "after") => void;
}) {
  const [form, setForm] = useState<Form>("picture");
  const draw = useCallback<Draw>((report) => [qrPicture(look, words, true, report)], [look, words]);
  const { drawing } = useDrawing(draw);
  const page = drawing?.pages[0];
  const logo = draft.logo?.data;

  const plan = useMemo<FilePlan>(() => {
    const name = fileName(words || draft.kind, "qr-code");
    const pages = async () => {
      const [first] = (await prepare(draw)).pages;
      if (!first) throw new Error("nothing drawn");
      return first;
    };
    return form === "svg"
      ? {
          name: `${name}.svg`,
          detail: "SVG, for a printing shop",
          make: async () =>
            new Blob([pageToSvg(await pages(), words || "QR code", logo ? [logo] : [])], {
              type: "image/svg+xml",
            }),
        }
      : {
          name: `${name}.png`,
          detail: "Picture",
          make: async () => pageToPicture(await pages(), sharpWidth(look, 1400)),
        };
  }, [form, draw, look, words, draft.kind, logo]);
  const { made, problem, again } = useMade(plan);

  const preview = page ? <PagePreview page={page} label="Your finished QR code" /> : null;

  if (step === "after")
    return (
      <ToolPage title="Your QR code is saved" trail={[{ name: "QR codes" }]}>
        <Panel className="mx-auto max-w-[640px] overflow-hidden">
          <AfterDownload plan={plan} made={made} picture={preview}>
            <NextStep
              icon={<Pencil aria-hidden="true" />}
              title="Change this code"
              text="Everything is still here"
              onClick={() => go("make")}
            />
            <NextStep
              icon={<Plus aria-hidden="true" />}
              title="Get it in another form"
              text="A picture or SVG"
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

  return (
    <ToolPage title="Your QR code is ready" trail={[{ name: "QR codes" }]}>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border lg:max-w-[440px]">
          {preview}
        </div>
        <div className="lg:rounded-[20px] lg:border lg:border-border lg:bg-background lg:p-8 lg:shadow-preview">
          <Button variant="ghost" className="-ml-3 text-primary" onClick={() => go("make")}>
            <ArrowLeft aria-hidden="true" />
            Change the code
          </Button>
          <div className="mt-3">
            <Choice
              label="What do you need?"
              options={[
                { value: "picture", name: "Picture" },
                { value: "svg", name: "SVG" },
              ]}
              value={form}
              onChange={setForm}
            />
            <p className="mt-3 text-[15px] text-ink-soft">
              {form === "svg"
                ? "For a printing shop or a designer. It stays sharp at any size."
                : "For WhatsApp, Facebook, a flyer or a sign."}
            </p>
          </div>
          <div className="mt-7 border-t border-border pt-6">
            <GetFile
              plan={plan}
              made={made}
              problem={problem}
              again={again}
              onSaved={() => go("after")}
            />
            {form === "picture" && made ? <CopyPicture blob={made.blob} /> : null}
          </div>
        </div>
      </div>
    </ToolPage>
  );
}
